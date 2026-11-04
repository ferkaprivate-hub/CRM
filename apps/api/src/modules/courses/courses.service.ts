import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { FindManyOptions } from 'typeorm';
import { In } from 'typeorm';
import type { Paginated } from '@edu/contracts';
import { CrudService } from '../../common/services/crud.service';
import { ClockService } from '../../common/services/clock.service';
import type { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { TenantContext } from '../../common/tenant/tenant-context';
import { TenantRepository, TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Course, CourseSession, Room } from '../../database/entities';
import { msg } from '../../common/i18n';
import { scheduleStatus } from '../schedules/lesson-dates';
import { GroupAccessService } from './group-access.service';
import type { CourseSessionInputDto, CreateCourseDto, UpdateCourseDto } from './dto/course.dto';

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

  /**
   * Create a group together with its weekly list, at a private school.
   *
   * Named rather than overriding `create`: the inherited one takes a
   * `DeepPartial<Course>`, and narrowing a parameter in an override is the
   * kind of thing that typechecks nowhere and surprises everywhere. The
   * controller asks for this by name.
   */
  async createWithSessions(dto: CreateCourseDto): Promise<Course> {
    const { sessions, ...rest } = dto;
    this.assertWeeklyListAllowed(sessions);
    const course = await this.create(rest);
    if (sessions) await this.replaceSessions(course.id, sessions);
    return this.findOne(course.id);
  }

  async updateWithSessions(id: string, dto: UpdateCourseDto): Promise<Course> {
    const { sessions, ...rest } = dto;
    this.assertWeeklyListAllowed(sessions);
    await this.update(id, rest);
    // Absent means "leave the schedule alone"; an empty array means "clear
    // it". `??` would conflate the two and silently wipe a timetable on any
    // edit that did not happen to include one.
    if (sessions !== undefined) await this.replaceSessions(id, sessions);
    return this.findOne(id);
  }

  /** A course centre's lessons live in schedules, which is what gives them dates. */
  private assertWeeklyListAllowed(sessions: CourseSessionInputDto[] | undefined): void {
    if (sessions !== undefined && this.tenant.orgType !== 'private_school') {
      throw new BadRequestException(msg('session.schoolOnly'));
    }
  }

  /**
   * Swap the group's whole weekly list.
   *
   * Replacing rather than diffing: the editor hands over the list it has on
   * screen, and a slot here carries nothing that outlives it — no attendance, no
   * marks — so there is nothing a stable row id would protect.
   */
  private async replaceSessions(courseId: string, input: CourseSessionInputDto[]): Promise<void> {
    this.assertNoOverlap(input);
    await this.assertRoomsInOffice(courseId, input);
    const existing = await this.sessions.find({ where: { courseId } });
    for (const row of existing) await this.sessions.delete(row.id);

    if (input.length === 0) return;
    await this.sessions.save(
      input.map((s) =>
        this.sessions.create({
          courseId,
          scheduleId: null,
          dayOfWeek: s.dayOfWeek as CourseSession['dayOfWeek'],
          startTime: s.startTime,
          endTime: s.endTime,
          roomId: s.roomId ?? null,
        }),
      ),
    );
  }

  /**
   * A group's lessons stay in its own branch.
   *
   * The editor only offers rooms from the right branch, but that is a
   * convenience, not a rule: without this a stale form or a direct call could
   * put Monday's lesson in a room on the other side of the city, and the
   * camera button would then offer a picture of somewhere nobody is.
   *
   * A group with no branch is left alone — it has no branch to disagree with.
   */
  private async assertRoomsInOffice(courseId: string, input: CourseSessionInputDto[]): Promise<void> {
    const roomIds = [...new Set(input.map((s) => s.roomId).filter((id): id is string => Boolean(id)))];
    if (roomIds.length === 0) return;

    const course = await this.findOne(courseId);
    if (!course.officeId) return;

    const rooms = await this.rooms.find({ where: roomIds.map((id) => ({ id })) });
    for (const room of rooms) {
      if (room.officeId !== course.officeId) {
        throw new BadRequestException(msg('session.roomNotInOffice', { room: room.name }));
      }
    }
  }

  /**
   * A group cannot be in two places at once.
   *
   * The database already refuses two slots that start at the same minute on the
   * same day, but 15:00–16:30 and 16:00–17:30 are a different kind of wrong: both
   * would count as "live now", and the camera button would have to pick one at
   * random.
   */
  private assertNoOverlap(input: CourseSessionInputDto[]): void {
    for (const s of input) {
      if (s.endTime <= s.startTime) throw new BadRequestException(msg('session.times'));
    }
    const byDay = new Map<number, CourseSessionInputDto[]>();
    for (const s of input) byDay.set(s.dayOfWeek, [...(byDay.get(s.dayOfWeek) ?? []), s]);

    for (const slots of byDay.values()) {
      const sorted = [...slots].sort((a, b) => a.startTime.localeCompare(b.startTime));
      for (let i = 1; i < sorted.length; i++) {
        if (sorted[i].startTime < sorted[i - 1].endTime) {
          throw new BadRequestException(msg('session.overlap'));
        }
      }
    }
  }

  /**
   * What cards and pickers mean by "this group's week". A slot with no schedule
   * is a private school's weekly list, which has no dates and is always current.
   * Otherwise it is the slots running now, or those of the next schedule if none
   * has started; slots of ended schedules are history and belong to the schedules
   * screen.
   */
  private keepCurrentSessions(course: Course): Course {
    const today = this.clock.today();
    const withStatus = (course.sessions ?? []).map((session) => ({
      session,
      status: session.schedule ? scheduleStatus(session.schedule, course, today) : 'running',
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
   * Ended schedules and lessons already held stay as they were. A private school's
   * form clears its own list, and `assertRoomsInOffice` checks what it sends.
   */
  override async update(id: string, dto: Omit<UpdateCourseDto, 'sessions'>): Promise<Course> {
    const before = await this.findOne(id);
    const updated = await super.update(id, dto);
    if (dto.officeId && dto.officeId !== before.officeId) await this.clearRoomsOutside(updated, dto.officeId);
    return this.findOne(id);
  }

  private async clearRoomsOutside(course: Course, officeId: string): Promise<void> {
    const today = this.clock.today();
    const sessions = await this.sessions.find({ where: { courseId: course.id }, relations: { schedule: true } });
    const live = sessions.filter((s) => s.roomId && s.schedule && scheduleStatus(s.schedule, course, today) !== 'ended');
    if (live.length === 0) return;
    const kept = new Set((await this.rooms.find({ where: { officeId }, select: { id: true } })).map((r) => r.id));
    for (const session of live) {
      if (!kept.has(session.roomId as string)) await this.sessions.update(session.id, { roomId: null });
    }
  }
}
