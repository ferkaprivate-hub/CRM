import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { FindManyOptions } from 'typeorm';
import { In } from 'typeorm';
import type { GroupPhase, Paginated } from '@edu/contracts';
import { CrudService } from '../../common/services/crud.service';
import { ClockService } from '../../common/services/clock.service';
import type { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { TenantContext } from '../../common/tenant/tenant-context';
import { TenantRepository, TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Course, CourseSession, Room } from '../../database/entities';
import { msg } from '../../common/i18n';
import { scheduleStatus } from '../schedules/lesson-dates';
import { PaymentTimelineService } from '../finance/payment-timeline.service';
import { GroupAccessService } from './group-access.service';
import { groupPhase } from './group-phase';
import type { CreateCourseDto, UpdateCourseDto } from './dto/course.dto';

/** "Courses" in the database; the UI calls them Groups. */
@Injectable()
export class CoursesService extends CrudService<Course> {
  private readonly sessions: TenantRepository<CourseSession>;
  private readonly rooms: TenantRepository<Room>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly clock: ClockService,
    private readonly access: GroupAccessService,
    private readonly tenant: TenantContext,
    private readonly timelines: PaymentTimelineService,
  ) {
    super(repos, Course, 'notFound.group', ['name', 'subject', 'level'], ['name', 'monthlyFee', 'createdAt'], {
      column: 'name',
      dir: 'ASC',
    });
    this.sessions = repos.forEntity(CourseSession);
    this.rooms = repos.forEntity(Room);
  }

  protected override listRelations(): FindManyOptions<Course>['relations'] {
    // The teacher's name is derived from this relation rather than stored on
    // the course; the old denormalized `teacher_name` column went stale every
    // time a teacher was renamed. Sessions and their rooms come too: the list
    // shows the weekly schedule, and a card has to know whether the room it
    // names has a camera on it.
    return { teacher: true, office: true, sessions: { room: true, schedule: { teacher: true } } };
  }

  /** A teacher account sees only the groups it teaches, whatever its role opens. */
  override async list(query: PaginationQueryDto): Promise<Paginated<Course>> {
    const own = await this.access.ownGroupIds();
    const page = await super.list(query, own ? { id: In(own) } : undefined);
    for (const course of page.items) this.keepCurrentSessions(course);
    return page;
  }

  override async findOne(id: string): Promise<Course> {
    const own = await this.access.ownGroupIds();
    if (own && !own.includes(id)) throw new NotFoundException(msg('notFound.group'));
    return this.keepCurrentSessions(await super.findOne(id));
  }

  /** A private school's group follows its dates; a centre's is switched by hand. */
  phaseOf(course: Course): GroupPhase | null {
    if (!this.isSchool) return null;
    return groupPhase(course.startDate, course.endDate, this.clock.today());
  }

  private get isSchool(): boolean {
    return this.tenant.orgType === 'private_school';
  }

  /**
   * At a private school the end date and the on/off switch are not the form's.
   * The end date comes from the school year of the group's classes
   * (`SchoolGroupDatesService`), and the group is running between its dates.
   * Dropped rather than refused, so a page loaded before this changed can still
   * save the rest of its form.
   */
  private formFields<T extends UpdateCourseDto>(dto: T): T {
    if (this.isSchool) {
      const {
        endDate: _endDate,
        isActive: _isActive,
        billingType: _billingType,
        billingWeekdays: _billingWeekdays,
        telegramChatId: _telegramChatId,
        ...rest
      } = dto;
      return rest as T;
    }
    const out = { ...dto };
    if (out.billingWeekdays) out.billingWeekdays = [...new Set(out.billingWeekdays)].sort((a, b) => a - b);
    if (out.telegramChatId !== undefined) out.telegramChatId = out.telegramChatId?.trim() || null;
    return out;
  }

  /**
   * A Kunlik group counts its lessons by its weekdays, so it cannot be without
   * them; an Oylik group keeps none, since nothing reads them.
   */
  private billingOf(dto: UpdateCourseDto, before?: Course): UpdateCourseDto {
    if (this.isSchool) return dto;
    const type = dto.billingType ?? before?.billingType ?? 'monthly';
    if (type === 'monthly') return dto.billingType || dto.billingWeekdays ? { ...dto, billingWeekdays: [] } : dto;
    const weekdays = dto.billingWeekdays ?? before?.billingWeekdays ?? [];
    if (weekdays.length === 0) throw new BadRequestException(msg('billing.dailyWeekdays'));
    return dto;
  }

  override async create(dto: CreateCourseDto): Promise<Course> {
    return super.create(this.billingOf(this.formFields(dto)) as CreateCourseDto);
  }

  /**
   * What cards and pickers mean by "this group's week": the slots running now,
   * or those of the next schedule if none has started. Slots of ended schedules
   * are history and belong to the schedules screen.
   */
  private keepCurrentSessions(course: Course): Course {
    const today = this.clock.today();
    const withStatus = (course.sessions ?? []).map((session) => ({
      session,
      status: scheduleStatus(session.schedule, course, today),
    }));
    const running = withStatus.filter((s) => s.status === 'running');
    const shown = running.length ? running : withStatus.filter((s) => s.status === 'upcoming');
    course.sessions = shown.map((s) => s.session);
    return course;
  }

  /**
   * Moving a group to another branch takes its lessons with it.
   *
   * The rooms already chosen are in the old building, so they are cleared on
   * every schedule still in use; the days and times are the part worth keeping.
   * Ended schedules and lessons already held stay as they were.
   */
  override async update(id: string, dto: UpdateCourseDto): Promise<Course> {
    const before = await this.findOne(id);
    const fields = this.billingOf(this.formFields(dto), before);
    const updated = await super.update(id, fields);
    if (dto.officeId && dto.officeId !== before.officeId) await this.clearRoomsOutside(updated, dto.officeId);
    if (this.billingMoved(before, updated)) {
      // A Kunlik month already recorded is worked out again from this month on,
      // so its difference against what was paid shows (the owner's decision).
      await this.timelines.recalculate({ courseId: id }, { fromMonth: this.clock.currentMonthKey() });
    }
    return this.findOne(id);
  }

  /** Whether anything a Kunlik month is worked out from changed. */
  private billingMoved(before: Course, after: Course): boolean {
    if (!PaymentTimelineService.isDaily(after)) return false;
    return (
      !PaymentTimelineService.isDaily(before) ||
      Number(before.monthlyFee) !== Number(after.monthlyFee) ||
      before.billingWeekdays.join(',') !== after.billingWeekdays.join(',') ||
      before.startDate !== after.startDate ||
      before.endDate !== after.endDate
    );
  }

  private async clearRoomsOutside(course: Course, officeId: string): Promise<void> {
    const today = this.clock.today();
    const sessions = await this.sessions.find({ where: { courseId: course.id }, relations: { schedule: true } });
    const live = sessions.filter((s) => s.roomId && scheduleStatus(s.schedule, course, today) !== 'ended');
    if (live.length === 0) return;
    const kept = new Set((await this.rooms.find({ where: { officeId }, select: { id: true } })).map((r) => r.id));
    for (const session of live) {
      if (!kept.has(session.roomId as string)) await this.sessions.update(session.id, { roomId: null });
    }
  }
}
