import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { In, IsNull, Not } from 'typeorm';
import { can, OPEN_TASK_STATUSES, type TaskStatus } from '@edu/contracts';
import { ClockService } from '../../common/services/clock.service';
import { TenantRepository, TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Task, User } from '../../database/entities';
import { msg } from '../../common/i18n';
import { NotificationsService } from '../notifications/notifications.service';
import type { AuthenticatedPrincipal } from '../auth/jwt.types';
import type { CreateTaskDto, TaskQueryDto, UpdateTaskDto } from './dto/task.dto';

const FINISHED: TaskStatus[] = ['done', 'cancelled'];

@Injectable()
export class TasksService {
  private readonly repo: TenantRepository<Task>;
  private readonly users: TenantRepository<User>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly clock: ClockService,
    private readonly notifications: NotificationsService,
  ) {
    this.repo = repos.forEntity(Task);
    this.users = repos.forEntity(User);
  }

  /** Today in the organization's zone — the only thing "overdue" is measured against. */
  private today(): string {
    return this.clock.today();
  }

  async list(query: TaskQueryDto, principal: AuthenticatedPrincipal): Promise<Task[]> {
    const where: Record<string, unknown> = {};

    // Without "see everyone's tasks" a person sees their own work and nothing
    // else, whatever they ask for.
    if (!can(principal.grants, 'tasks.viewAll')) where.assigneeId = principal.id;
    else if (query.assigneeId) where.assigneeId = query.assigneeId;

    if (query.studentId) where.studentId = query.studentId;
    if (query.status) where.status = query.status;
    else if (query.open === true) where.status = In([...OPEN_TASK_STATUSES]);
    else if (query.open === false) where.status = In(FINISHED);

    return this.repo.find({
      where,
      relations: { assignee: true, student: true, createdBy: true },
      // Soonest deadline first, and tasks with no deadline after those that
      // have one — a dated task is the one somebody is waiting on.
      order: { dueDate: { direction: 'ASC', nulls: 'LAST' }, createdAt: 'DESC' },
      take: 200,
    });
  }

  async findOne(id: string): Promise<Task> {
    const found = await this.repo.findOneById(id, {
      relations: { assignee: true, student: true, createdBy: true },
    });
    if (!found) throw new NotFoundException(msg('notFound.task'));
    return found;
  }

  async create(dto: CreateTaskDto, principal: AuthenticatedPrincipal): Promise<Task> {
    await this.assertAssignable(dto.assigneeId);

    const saved = await this.repo.save(
      this.repo.create({
        description: dto.description.trim(),
        assigneeId: dto.assigneeId,
        dueDate: dto.dueDate || null,
        studentId: dto.studentId || null,
        createdById: principal.id,
        status: 'open',
      }),
    );

    const task = await this.findOne(saved.id);
    await this.notifyAssigned(task);
    return task;
  }

  /**
   * Who may change what.
   *
   * The boss owns the task: its wording, its deadline, who does it. The
   * assignee owns only its progress. Letting an assignee rewrite the task
   * they were given would make the record of what was asked worthless.
   */
  async update(id: string, dto: UpdateTaskDto, principal: AuthenticatedPrincipal): Promise<Task> {
    const existing = await this.findOne(id);
    // Rewriting a task is the `tasks.update` permission; without it, the
    // assignee may still move their own task along.
    if (!can(principal.grants, 'tasks.update')) {
      if (existing.assigneeId !== principal.id) throw new ForbiddenException(msg('task.notYours'));
      const touchesMore = Object.keys(dto).some((key) => key !== 'status');
      if (touchesMore) throw new ForbiddenException(msg('task.statusOnly'));
    }

    if (dto.assigneeId && dto.assigneeId !== existing.assigneeId) await this.assertAssignable(dto.assigneeId);

    const patch: Partial<Task> = {};
    if (dto.description !== undefined) patch.description = dto.description.trim();
    if (dto.assigneeId !== undefined) patch.assigneeId = dto.assigneeId;
    if (dto.dueDate !== undefined) patch.dueDate = dto.dueDate || null;

    if (dto.status !== undefined && dto.status !== existing.status) {
      patch.status = dto.status;
      // Stamped when it leaves the work list and cleared if it comes back, so
      // "when was this finished" never answers for a task that is open again.
      patch.completedAt = FINISHED.includes(dto.status) ? new Date() : null;
      // Reopening something that was already flagged late should be able to
      // go late again.
      if (!FINISHED.includes(dto.status)) patch.overdueNotifiedAt = null;
    }

    // A new deadline is a fresh promise; the old warning should not silence it.
    if (dto.dueDate !== undefined && dto.dueDate !== existing.dueDate) patch.overdueNotifiedAt = null;

    await this.repo.update(id, patch);
    const task = await this.findOne(id);

    if (dto.assigneeId && dto.assigneeId !== existing.assigneeId) await this.notifyAssigned(task);
    return task;
  }

  async remove(id: string): Promise<Task> {
    const existing = await this.findOne(id);
    await this.repo.delete(id);
    return existing;
  }

  /** Past its deadline and still to do. Never stored — see the entity. */
  isOverdue(task: Task, today = this.today()): boolean {
    return Boolean(task.dueDate) && !FINISHED.includes(task.status) && task.dueDate! < today;
  }

  /**
   * The assignee must be a real, active member of staff in this organization.
   *
   * Teachers are excluded deliberately: they never see the Staff screens, and
   * a task nobody can open is worse than no task at all.
   */
  private async assertAssignable(userId: string): Promise<void> {
    const user = await this.users.findOneById(userId);
    if (!user || user.role === 'teacher') throw new BadRequestException(msg('task.assigneeInvalid'));
    if (user.status !== 'active') throw new BadRequestException(msg('task.assigneeDisabled'));
  }

  private async notifyAssigned(task: Task): Promise<void> {
    await this.notifications.create({
      actorType: 'user',
      actorId: task.assigneeId,
      type: 'task.assigned',
      title: msg('task.assignedTitle').message,
      body: task.description.slice(0, 280),
      link: 'tasks',
    });
  }

  /**
   * Everything late that nobody has been warned about yet.
   *
   * Reads across every organization at once, which is why the sweep runs on
   * the admin connection: it has no request behind it and therefore no
   * `app.org_id`, and RLS would hand a tenant-scoped query nothing at all.
   */
  overdueFilter() {
    return {
      dueDate: Not(IsNull()),
      status: In([...OPEN_TASK_STATUSES]),
      overdueNotifiedAt: IsNull(),
    };
  }
}
