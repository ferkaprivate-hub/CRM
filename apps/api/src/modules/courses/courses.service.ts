import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { FindManyOptions } from 'typeorm';
import { In, MoreThan } from 'typeorm';
import type { GroupPhase, Paginated } from '@edu/contracts';
import { CrudService } from '../../common/services/crud.service';
import { ClockService } from '../../common/services/clock.service';
import type { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { TenantContext } from '../../common/tenant/tenant-context';
import { TenantRepository, TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { AttendanceNotice, Course, CourseLesson, CourseSession, Enrollment, Payment, Room } from '../../database/entities';
import { toNumber } from '../../database/transformers';
import { msg } from '../../common/i18n';
import { scheduleStatus } from '../schedules/lesson-dates';
import { PaymentTimelineService } from '../finance/payment-timeline.service';
import { PaymentStopsService } from '../payment-stops/payment-stops.service';
import { GroupAccessService } from './group-access.service';
import { groupPhase } from './group-phase';
import type { CreateCourseDto, UpdateCourseDto } from './dto/course.dto';

/** "Courses" in the database; the UI calls them Groups. */
@Injectable()
export class CoursesService extends CrudService<Course> {
  private readonly sessions: TenantRepository<CourseSession>;
  private readonly rooms: TenantRepository<Room>;
  private readonly payments: TenantRepository<Payment>;
  private readonly lessons: TenantRepository<CourseLesson>;
  private readonly notices: TenantRepository<AttendanceNotice>;
  private readonly enrollments: TenantRepository<Enrollment>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly clock: ClockService,
    private readonly access: GroupAccessService,
    private readonly tenant: TenantContext,
    private readonly timelines: PaymentTimelineService,
    private readonly stops: PaymentStopsService,
  ) {
    super(repos, Course, 'notFound.group', ['name', 'subject', 'level'], ['name', 'monthlyFee', 'createdAt'], {
      column: 'name',
      dir: 'ASC',
    });
    this.sessions = repos.forEntity(CourseSession);
    this.rooms = repos.forEntity(Room);
    this.payments = repos.forEntity(Payment);
    this.lessons = repos.forEntity(CourseLesson);
    this.notices = repos.forEntity(AttendanceNotice);
    this.enrollments = repos.forEntity(Enrollment);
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
   * How many students each group holds: its active enrolments, which is what
   * the group's own page counts. One query for a whole page of groups. The
   * Groups page used to count them in the browser from the centre's first 100
   * enrolments, so a bigger centre saw numbers that were too low.
   */
  async enrolledCounts(courseIds: string[]): Promise<Map<string, number>> {
    if (courseIds.length === 0) return new Map();
    const rows = await this.enrollments
      .createQueryBuilder('enrollment')
      .select('enrollment.courseId', 'courseId')
      .addSelect('COUNT(*)', 'count')
      .andWhere('enrollment.courseId IN (:...courseIds)', { courseIds })
      .andWhere("enrollment.status = 'active'")
      .groupBy('enrollment.courseId')
      .getRawMany<{ courseId: string; count: string }>();
    return new Map(rows.map((row) => [row.courseId, toNumber(row.count)]));
  }

  /** Every group follows its dates: nobody switches one on or off by hand. */
  phaseOf(course: Course): GroupPhase {
    return groupPhase(course.startDate, course.endDate, this.clock.today());
  }

  private get isSchool(): boolean {
    return this.tenant.orgType === 'private_school';
  }

  /**
   * The end date and the on/off switch are never the form's. A school's group
   * ends with the school year of its classes (`SchoolGroupDatesService`), a
   * centre's when its last schedule ends (`CentreGroupDatesService`), and both
   * are running between their dates (the owner's decisions). Dropped rather than
   * refused, so a page loaded before this changed can still save the rest of
   * its form.
   */
  private formFields<T extends UpdateCourseDto>(dto: T): T {
    const { endDate: _endDate, isActive: _isActive, ...kept } = dto;
    if (this.isSchool) {
      const {
        billingWeekdays: _billingWeekdays,
        telegramChatId: _telegramChatId,
        parentsChatId: _parentsChatId,
        reportLanguage: _reportLanguage,
        ...rest
      } = kept;
      return rest as T;
    }
    const out = { ...kept } as T;
    if (out.billingWeekdays) out.billingWeekdays = [...new Set(out.billingWeekdays)].sort((a, b) => a - b);
    if (out.telegramChatId !== undefined) out.telegramChatId = out.telegramChatId?.trim() || null;
    if (out.parentsChatId !== undefined) out.parentsChatId = out.parentsChatId?.trim() || null;
    return out;
  }

  /**
   * A centre group's status comes from its start date, so one is required (the
   * owner's decision). A new group must have one, and an edit may leave it out
   * of the body but cannot empty it. A group made before this keeps none until
   * somebody types it, and counts as running meanwhile.
   */
  private startDateOf<T extends UpdateCourseDto>(dto: T, creating: boolean): T {
    if (this.isSchool) return dto;
    if ((creating || dto.startDate !== undefined) && !dto.startDate) {
      throw new BadRequestException(msg('group.startDateRequired'));
    }
    return dto;
  }

  /**
   * A centre group's lesson days are asked for whether the centre bills Oylik
   * or Kunlik (the owner's decision), so switching to Kunlik later has them to
   * count. A new group must have one; an edit may leave them out of the body,
   * but cannot empty them. A group made before they were asked for keeps none
   * until somebody picks them.
   */
  private lessonDaysOf<T extends UpdateCourseDto>(dto: T, creating: boolean): T {
    if (this.isSchool) return dto;
    const days = dto.billingWeekdays;
    if ((creating || days !== undefined) && (days ?? []).length === 0) {
      throw new BadRequestException(msg('billing.dailyWeekdays'));
    }
    return dto;
  }

  override async create(dto: CreateCourseDto): Promise<Course> {
    return super.create(this.startDateOf(this.lessonDaysOf(this.formFields(dto), true), true));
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
    const fields = this.startDateOf(this.lessonDaysOf(this.formFields(dto), false), false);
    const updated = await super.update(id, fields);
    // A newly linked Telegram chat gets today's debtor list, not tomorrow's.
    if (fields.telegramChatId !== undefined && (fields.telegramChatId ?? null) !== (before.telegramChatId ?? null)) {
      await this.repo.update(id, { telegramDebtorsSentOn: null });
    }
    // A parents' chat set or corrected after 21:00 still gets today's table.
    if (fields.parentsChatId !== undefined && (fields.parentsChatId ?? null) !== (before.parentsChatId ?? null)) {
      const sent = await this.notices.findOne({ where: { key: `parents:${id}:${this.clock.today()}` } });
      if (sent) await this.notices.delete(sent.id);
    }
    if (dto.officeId && dto.officeId !== before.officeId) await this.clearRoomsOutside(updated, dto.officeId);
    if (await this.billingMoved(before, updated)) {
      // A Kunlik month already recorded is worked out again from this month on,
      // so its difference against what was paid shows (the owner's decision).
      await this.timelines.recalculate({ courseId: id }, { fromMonth: this.clock.currentMonthKey() });
    }
    // A new fee, start date or lesson days can leave a stopped student owing nothing late.
    await this.stops.refresh({ courseId: id });
    return this.findOne(id);
  }

  /**
   * Whether anything a month billed by lessons is worked out from changed.
   * Under Oylik nothing is: a recorded Oylik month is what was agreed. The end
   * date is not here: it moves with the schedules, and `CentreGroupDatesService`
   * does the same when it does.
   */
  private async billingMoved(before: Course, after: Course): Promise<boolean> {
    if (!(await this.timelines.isDaily(after))) return false;
    return (
      Number(before.monthlyFee) !== Number(after.monthlyFee) ||
      before.billingWeekdays.join(',') !== after.billingWeekdays.join(',') ||
      before.startDate !== after.startDate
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

  /**
   * A group with money paid into it can't be deleted (the owner's decision of
   * 2026-11-26): deleting took every payment with it. A group ends on its own —
   * with its last schedule at a centre, with its classes' year at a school.
   */
  override async remove(id: string): Promise<Course> {
    await this.findOne(id);
    if (await this.payments.exists({ courseId: id, amountPaid: MoreThan(0) })) {
      throw new ConflictException(msg('group.hasPayments'));
    }
    // Deleting the group would cascade its lessons away and shrink a teacher's
    // month that was already paid (a payout not cancelled), so it is refused.
    const paidLessons = await this.lessons
      .createQueryBuilder('l')
      .andWhere('l.course_id = :id', { id })
      .andWhere('l.attendance_completed_at IS NOT NULL')
      .andWhere(
        `EXISTS (SELECT 1 FROM salary_payouts p
                 WHERE p.organization_id = l.organization_id
                   AND p.teacher_id = l.teacher_id
                   AND p.month = date_trunc('month', l.date)::date
                   AND p.cancelled_at IS NULL)`,
      )
      .getExists();
    if (paidLessons) throw new ConflictException(msg('group.hasPaidLessons'));
    await this.stops.leave({ courseId: id });
    return super.remove(id);
  }
}
