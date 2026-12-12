import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Between, In } from 'typeorm';
import { firstDayOfMonth, lastDayOfMonth, monthKeyOf, monthRange } from '@edu/core';
import type {
  AttendanceCountsDto,
  DateOnly,
  MonthKey,
  SalaryAdjustmentDto,
  SalaryDetailDto,
  SalaryMonthDto,
  SalaryPayoutDto,
  SalaryPayoutResultDto,
  SalaryRowDto,
  SkippedLessonDto,
  TeacherSalaryMonthsDto,
} from '@edu/contracts';
import {
  salaryForMonth,
  salaryTermsFor,
  type SalaryMonthResult,
  type SalaryTariffRow,
  type SalaryTermRow,
  type WorkPeriod,
} from '@edu/finance';
import { msg } from '../../common/i18n';
import { ClockService } from '../../common/services/clock.service';
import { TenantContext } from '../../common/tenant/tenant-context';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import {
  AttendanceCheck,
  CourseLesson,
  CourseSchedule,
  SalaryAdjustment,
  SalaryPayout,
  Teacher,
  TeacherSalaryTerm,
  TeacherWorkPeriod,
  User,
} from '../../database/entities';
import { toNumber } from '../../database/transformers';
import { SettingsService } from '../settings/settings.service';
import { LessonCalendarService } from '../schedules/lesson-calendar.service';
import { hhmm } from '../schedules/lesson-dates';
import type { CancelSalaryPayoutDto, RecordSalaryPayoutDto } from './dto/salary.dto';
import { SalaryAccessService } from './salary-access.service';
import { SalaryTariffsService } from './salary-tariffs.service';

/** Money is kept to the tiyin; floating sums are rounded back to it before they are compared or shown. */
const cents = (value: number): number => Math.round(value * 100) / 100;

const fullName = (t: Pick<Teacher, 'firstName' | 'lastName'>): string => `${t.firstName} ${t.lastName}`.trim();

/** One counted lesson as the engine sees it, carrying what the breakdown shows. */
interface LessonInput {
  lessonId: string;
  teacherId: string;
  date: DateOnly;
  startTime: string;
  courseId: string;
  courseName: string;
  attendanceSaved: boolean;
  counts: AttendanceCountsDto | null;
}

/** Everything a range of months is worked out from, loaded once. */
interface Loaded {
  today: DateOnly;
  teachers: Teacher[];
  periods: Map<string, WorkPeriod[]>;
  terms: Map<string, SalaryTermRow[]>;
  tariffs: Map<string, SalaryTariffRow>;
  lessons: Map<string, LessonInput[]>;
  payouts: Map<string, SalaryPayout[]>;
  /** KPI and penalties, cancelled ones included; none for a teacher account (see `load`). */
  adjustments: Map<string, SalaryAdjustment[]>;
  /** `teacherId|YYYY-MM` → lessons before today with no attendance saved. */
  unmarked: Map<string, number>;
}

const push = <K, V>(map: Map<K, V[]>, key: K, value: V): void => {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
};

/**
 * Teacher salaries: loads rows and hands them to `@edu/finance`, which holds
 * every rule about what a month is worth. A month's pay is never stored.
 *
 * Payouts are a ledger apart from Expenses (the owner's decision): recording
 * one creates no Expenses row and does not move the dashboard's profit. KPI and
 * penalties are a second ledger, written by `SalaryAdjustmentsService` and
 * counted here: the month's pay is salary + KPI − penalties.
 */
@Injectable()
export class SalariesService {
  private readonly teachers: TenantRepository<Teacher>;
  private readonly periods: TenantRepository<TeacherWorkPeriod>;
  private readonly terms: TenantRepository<TeacherSalaryTerm>;
  private readonly payouts: TenantRepository<SalaryPayout>;
  private readonly adjustments: TenantRepository<SalaryAdjustment>;
  private readonly checks: TenantRepository<AttendanceCheck>;
  private readonly lessons: TenantRepository<CourseLesson>;
  private readonly schedules: TenantRepository<CourseSchedule>;
  private readonly users: TenantRepository<User>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly clock: ClockService,
    private readonly tenant: TenantContext,
    private readonly access: SalaryAccessService,
    private readonly tariffs: SalaryTariffsService,
    private readonly calendar: LessonCalendarService,
    private readonly settings: SettingsService,
  ) {
    this.teachers = repos.forEntity(Teacher);
    this.periods = repos.forEntity(TeacherWorkPeriod);
    this.terms = repos.forEntity(TeacherSalaryTerm);
    this.payouts = repos.forEntity(SalaryPayout);
    this.adjustments = repos.forEntity(SalaryAdjustment);
    this.checks = repos.forEntity(AttendanceCheck);
    this.lessons = repos.forEntity(CourseLesson);
    this.schedules = repos.forEntity(CourseSchedule);
    this.users = repos.forEntity(User);
  }

  // ── Reading ────────────────────────────────────────────────────────────

  /**
   * One month for every teacher who worked in it, taught a counted lesson in
   * it, was paid for it or was given a KPI or a penalty in it. A teacher
   * account sees its own row only.
   */
  async month(requested?: MonthKey): Promise<SalaryMonthDto> {
    const month = this.assertNotFuture(requested ?? this.clock.currentMonthKey());
    const own = await this.access.ownTeacherId();
    const loaded = await this.load(month, month, own);
    const first = firstDayOfMonth(month);
    const last = lastDayOfMonth(month);

    const rows: SalaryRowDto[] = [];
    for (const teacher of loaded.teachers) {
      const worked = (loaded.periods.get(teacher.id) ?? []).some(
        (p) => p.startedOn <= last && (p.endedOn === null || p.endedOn >= first),
      );
      const taught = (loaded.lessons.get(teacher.id) ?? []).length > 0;
      const paid = (loaded.payouts.get(teacher.id) ?? []).length > 0;
      const adjusted = (loaded.adjustments.get(teacher.id) ?? []).length > 0;
      if (worked || taught || paid || adjusted) rows.push(this.compute(loaded, teacher, month).row);
    }
    rows.sort((a, b) => a.teacherName.localeCompare(b.teacherName));

    const totals = rows.reduce(
      (sum, r) => ({
        kpi: cents(sum.kpi + r.kpi),
        penalties: cents(sum.penalties + r.penalties),
        total: cents(sum.total + (r.total ?? 0)),
        paid: cents(sum.paid + r.paid),
        owed: cents(sum.owed + r.owed),
        overpaid: cents(sum.overpaid + r.overpaid),
      }),
      { kpi: 0, penalties: 0, total: 0, paid: 0, owed: 0, overpaid: 0 },
    );

    return {
      month,
      today: loaded.today,
      running: monthKeyOf(loaded.today) === month,
      firstMonth: (await this.firstMonth(own)) ?? this.clock.currentMonthKey(),
      hasTariffs: await this.tariffs.hasAny(),
      rows,
      totals,
    };
  }

  /** One teacher's month with the lessons, days and payouts it was worked out from. */
  async detail(teacherId: string, requested?: MonthKey): Promise<SalaryDetailDto> {
    const teacher = await this.access.requireTeacher(teacherId);
    const month = this.assertNotFuture(requested ?? this.clock.currentMonthKey());
    return this.detailOf(teacher, month);
  }

  /** A teacher's months from their first tariff, payout, KPI or penalty to now, newest first. */
  async months(teacherId: string): Promise<TeacherSalaryMonthsDto> {
    const teacher = await this.access.requireTeacher(teacherId);
    const today = this.clock.today();
    const current = this.clock.currentMonthKey();
    const start = await this.firstMonth(teacher.id);
    if (!start || start > current) return { teacherId: teacher.id, today, months: [] };

    const loaded = await this.load(start, current, teacher.id);
    const months = monthRange(start, current, 600)
      .reverse()
      .map((month) => ({ ...this.compute(loaded, teacher, month).row, month, running: month === current }));
    return { teacherId: teacher.id, today, months };
  }

  // ── Payouts ────────────────────────────────────────────────────────────

  /**
   * Pay a teacher for a month, in full or in part.
   *
   * Recording is a read-modify-write on what is owed, so the teacher's row is
   * locked first (`SELECT … FOR UPDATE`): two payouts racing for the same
   * month would otherwise both see the old balance and together pay more than
   * the month is worth, each answering 201. The month is derived, so there is
   * no month row to lock.
   */
  async recordPayout(teacherId: string, dto: RecordSalaryPayoutDto): Promise<SalaryPayoutResultDto> {
    this.access.assertCanWrite();
    const month = this.assertNotFuture(dto.month);
    if (dto.amount !== undefined && !(dto.amount > 0)) throw new BadRequestException(msg('salary.amountPositive'));
    const today = this.clock.today();
    const paidOn = dto.paidOn ?? today;
    if (paidOn > today) throw new BadRequestException(msg('salary.paidOnFuture'));
    await this.assertPaymentMethod(dto.paymentMethod);

    const teacher = await this.lockTeacher(teacherId);
    const { row } = this.compute(await this.load(month, month, teacher.id), teacher, month);
    if (row.total === null) throw new BadRequestException(msg('salary.noTariff', { month }));
    if (dto.amount === undefined && !(row.owed > 0)) throw new BadRequestException(msg('salary.nothingOwed', { month }));
    const amount = cents(dto.amount ?? row.owed);
    if (amount > row.owed) {
      throw new BadRequestException(msg('salary.exceedsOwed', { month, outstanding: row.owed }));
    }

    const actor = this.requireActor();
    const saved = await this.payouts.save(
      this.payouts.create({
        teacherId: teacher.id,
        month: firstDayOfMonth(month),
        amount,
        paidOn,
        paymentMethod: dto.paymentMethod || null,
        notes: dto.notes?.trim() || null,
        recordedByType: actor.type,
        recordedById: actor.id,
        cancelledAt: null,
        cancelledByType: null,
        cancelledById: null,
        cancelReason: null,
      }),
    );
    return this.withPayout(await this.detailOf(teacher, month), saved.id);
  }

  /** A wrong payout is cancelled and kept, never deleted. Takes the same lock as recording. */
  async cancelPayout(id: string, dto: CancelSalaryPayoutDto): Promise<SalaryPayoutResultDto> {
    this.access.assertCanWrite();
    const found = await this.payouts.findOneById(id);
    if (!found) throw new NotFoundException(msg('notFound.salaryPayout'));
    const teacher = await this.lockTeacher(found.teacherId);
    const payout = await this.payouts.findOneById(id);
    if (!payout) throw new NotFoundException(msg('notFound.salaryPayout'));
    if (payout.cancelledAt) throw new ConflictException(msg('salary.payoutCancelled'));

    const actor = this.requireActor();
    await this.payouts.update(payout.id, {
      cancelledAt: new Date(),
      cancelledByType: actor.type,
      cancelledById: actor.id,
      cancelReason: dto.reason?.trim() || null,
    });
    return this.withPayout(await this.detailOf(teacher, monthKeyOf(payout.month)), payout.id);
  }

  // ── Internals ──────────────────────────────────────────────────────────

  assertNotFuture(month: MonthKey): MonthKey {
    if (month > this.clock.currentMonthKey()) throw new BadRequestException(msg('salary.futureMonth', { month }));
    return month;
  }

  private requireActor(): { type: 'user' | 'admin'; id: string } {
    const actor = this.tenant.actor;
    if (!actor) throw new Error('A salary write ran without an actor.');
    return actor;
  }

  /** Validated against the organization's own list, as payments are. */
  private async assertPaymentMethod(method: string | null | undefined): Promise<void> {
    if (!method) return;
    const allowed = await this.settings.allowedPaymentMethods();
    if (!allowed.includes(method)) {
      throw new BadRequestException(msg('payment.methodNotAllowed', { method, allowed: allowed.join(', ') }));
    }
  }

  /**
   * The row every write to a teacher's pay takes first: a payout, a KPI, a
   * penalty and their cancelling all change what is owed, so they wait for each
   * other (`recordPayout` says why).
   */
  async lockTeacher(id: string): Promise<Teacher> {
    const teacher = await this.teachers
      .createQueryBuilder('t')
      .setLock('pessimistic_write')
      .andWhere('t.id = :id', { id })
      .getOne();
    if (!teacher) throw new NotFoundException(msg('notFound.teacher'));
    return teacher;
  }

  /**
   * The earliest month with a term, a payout, a KPI or a penalty — for one
   * teacher, or for the organization; null when there is none. `null` as the
   * argument (a teacher account with no teacher record) finds nothing.
   */
  private async firstMonth(teacherId: string | null | undefined): Promise<MonthKey | null> {
    if (teacherId === null) return null;
    const termQuery = this.terms.createQueryBuilder('t').select('MIN(t.from_month)::text', 'first');
    const payoutQuery = this.payouts.createQueryBuilder('p').select('MIN(p.month)::text', 'first');
    const adjustmentQuery = this.adjustments.createQueryBuilder('a').select('MIN(a.month)::text', 'first');
    if (teacherId) {
      termQuery.andWhere('t.teacher_id = :teacherId', { teacherId });
      payoutQuery.andWhere('p.teacher_id = :teacherId', { teacherId });
      adjustmentQuery.andWhere('a.teacher_id = :teacherId', { teacherId });
    }
    const [term, payout, adjustment] = await Promise.all([
      termQuery.getRawOne<{ first: string | null }>(),
      payoutQuery.getRawOne<{ first: string | null }>(),
      this.access.isTeacherAccount() ? null : adjustmentQuery.getRawOne<{ first: string | null }>(),
    ]);
    const dates = [term?.first, payout?.first, adjustment?.first].filter((d): d is string => !!d).sort();
    return dates.length > 0 ? monthKeyOf(dates[0]) : null;
  }

  /**
   * The earliest month a KPI or a penalty can be given for: the month the
   * teacher started here, or earlier if a month on record is — a tariff, a
   * payout, a skipped lesson. Never later than the current month.
   */
  async earliestMonth(teacherId: string): Promise<MonthKey> {
    const [recorded, started, skipped] = await Promise.all([
      this.firstMonth(teacherId),
      this.periods
        .createQueryBuilder('w')
        .select('MIN(w.started_on)::text', 'first')
        .andWhere('w.teacher_id = :teacherId', { teacherId })
        .getRawOne<{ first: string | null }>(),
      this.checks
        .createQueryBuilder('c')
        .select('MIN(c.date)::text', 'first')
        .andWhere('c.teacher_id = :teacherId', { teacherId })
        .andWhere('c.on_time = false')
        .getRawOne<{ first: string | null }>(),
    ]);
    const months = [started?.first, skipped?.first].filter((d): d is string => !!d).map((d) => monthKeyOf(d));
    return [...months, ...(recorded ? [recorded] : []), this.clock.currentMonthKey()].sort()[0];
  }

  /**
   * Load what the months `from`..`to` are worked out from, for one teacher or
   * all of them (`null`: a teacher account with no teacher record — nothing).
   *
   * A teacher account gets no KPI or penalty: the teacher is told nothing of
   * them (the owner's decision), so a director's role that opens salaries to a
   * teacher shows the salary alone.
   */
  private async load(from: MonthKey, to: MonthKey, teacherId: string | null | undefined): Promise<Loaded> {
    const today = this.clock.today();
    const empty: Loaded = {
      today,
      teachers: [],
      periods: new Map(),
      terms: new Map(),
      tariffs: new Map(),
      lessons: new Map(),
      payouts: new Map(),
      adjustments: new Map(),
      unmarked: new Map(),
    };
    if (teacherId === null) return empty;
    const first = firstDayOfMonth(from);
    const last = lastDayOfMonth(to);
    const byTeacher = teacherId ? { teacherId } : {};

    const lessonQuery = this.lessons
      .createQueryBuilder('l')
      .innerJoinAndSelect('l.course', 'c')
      .andWhere('l.teacher_id IS NOT NULL')
      .andWhere('l.attendance_completed_at IS NOT NULL')
      .andWhere('l.date BETWEEN :first AND :last', { first, last });
    if (teacherId) lessonQuery.andWhere('l.teacher_id = :teacherId', { teacherId });

    const [teachers, periodRows, termRows, tariffs, lessonRows, payoutRows, adjustmentRows] = await Promise.all([
      teacherId ? this.teachers.find({ where: { id: teacherId } }) : this.teachers.find(),
      this.periods.find({ where: byTeacher }),
      this.terms.find({ where: byTeacher }),
      this.tariffs.engineMap(),
      lessonQuery.getMany(),
      this.payouts.find({
        where: { ...byTeacher, month: Between(first, firstDayOfMonth(to)) },
        order: { paidOn: 'ASC', createdAt: 'ASC' },
      }),
      this.access.isTeacherAccount()
        ? []
        : this.adjustments.find({
            where: { ...byTeacher, month: Between(first, firstDayOfMonth(to)) },
            order: { createdAt: 'ASC' },
          }),
    ]);

    const loaded: Loaded = { ...empty, teachers, tariffs };
    for (const p of periodRows) push(loaded.periods, p.teacherId, { startedOn: p.startedOn, endedOn: p.endedOn });
    for (const t of termRows) push(loaded.terms, t.teacherId, { fromMonth: monthKeyOf(t.fromMonth), tariffId: t.tariffId });
    for (const p of payoutRows) push(loaded.payouts, p.teacherId, p);
    for (const a of adjustmentRows) push(loaded.adjustments, a.teacherId, a);

    const counts = await this.calendar.countsFor(lessonRows.map((l) => l.id));
    for (const l of lessonRows) {
      if (!l.teacherId) continue;
      push(loaded.lessons, l.teacherId, {
        lessonId: l.id,
        teacherId: l.teacherId,
        date: l.date,
        startTime: l.startTime.slice(0, 5),
        courseId: l.courseId,
        courseName: l.course.name,
        attendanceSaved: l.attendanceCompletedAt !== null,
        counts: counts.get(l.id) ?? null,
      });
    }

    // Lessons already past with no register saved are not counted; the page
    // says how many, so a missing lesson has a reason next to it.
    if (first <= today) {
      const until = last < today ? last : today;
      const courseIds = teacherId ? await this.groupsTaughtBy(teacherId) : undefined;
      const { lessons } = await this.calendar.between(first, until, courseIds);
      for (const lesson of lessons) {
        if (!lesson.teacherId || (teacherId && lesson.teacherId !== teacherId)) continue;
        if (this.calendar.stateOf(lesson, today) !== 'notTaken') continue;
        const key = `${lesson.teacherId}|${monthKeyOf(lesson.date)}`;
        loaded.unmarked.set(key, (loaded.unmarked.get(key) ?? 0) + 1);
      }
    }
    return loaded;
  }

  /** Every group a lesson of this teacher can come from: a schedule of theirs or a lesson given to them. */
  private async groupsTaughtBy(teacherId: string): Promise<string[]> {
    const [schedules, lessons] = await Promise.all([
      this.schedules.find({ where: { teacherId }, select: { id: true, courseId: true } }),
      this.lessons
        .createQueryBuilder('l')
        .select('DISTINCT l.course_id', 'courseId')
        .andWhere('l.teacher_id = :teacherId', { teacherId })
        .getRawMany<{ courseId: string }>(),
    ]);
    return [...new Set([...schedules.map((s) => s.courseId), ...lessons.map((l) => l.courseId)])];
  }

  private compute(
    loaded: Loaded,
    teacher: Teacher,
    month: MonthKey,
  ): { row: SalaryRowDto; result: SalaryMonthResult<LessonInput>; payouts: SalaryPayout[]; adjustments: SalaryAdjustment[] } {
    const terms = salaryTermsFor(month, loaded.terms.get(teacher.id) ?? [], loaded.tariffs);
    const payouts = (loaded.payouts.get(teacher.id) ?? []).filter((p) => monthKeyOf(p.month) === month);
    const paid = cents(payouts.filter((p) => !p.cancelledAt).reduce((sum, p) => sum + toNumber(p.amount), 0));
    const adjustments = (loaded.adjustments.get(teacher.id) ?? []).filter((a) => monthKeyOf(a.month) === month);
    const lessons = (loaded.lessons.get(teacher.id) ?? []).filter((l) => monthKeyOf(l.date) === month);
    const result = salaryForMonth(
      {
        month,
        terms,
        lessons,
        periods: loaded.periods.get(teacher.id) ?? [],
        adjustments: adjustments.map((a) => ({ kind: a.kind, amount: toNumber(a.amount), cancelled: a.cancelledAt !== null })),
        paid,
      },
      { today: loaded.today },
    );
    const row: SalaryRowDto = {
      teacherId: teacher.id,
      teacherName: fullName(teacher),
      teacherStatus: teacher.status,
      salaryType: terms?.type ?? null,
      tariffId: terms?.tariffId ?? null,
      tariffName: terms?.tariffName ?? null,
      rate: terms?.rate ?? null,
      lessonCount: result.lessonCount,
      studentCount: result.studentCount,
      daysWorked: result.daysWorked,
      daysInMonth: result.daysInMonth,
      unmarkedLessons: terms?.type === 'monthly' ? 0 : (loaded.unmarked.get(`${teacher.id}|${month}`) ?? 0),
      salary: result.salary === null ? null : cents(result.salary),
      kpi: cents(result.kpi),
      penalties: cents(result.penalties),
      total: result.total === null ? null : cents(result.total),
      paid: result.paid,
      owed: cents(result.owed),
      overpaid: cents(result.overpaid),
      status: result.status,
    };
    return { row, result, payouts, adjustments };
  }

  private async detailOf(teacher: Teacher, month: MonthKey): Promise<SalaryDetailDto> {
    const loaded = await this.load(month, month, teacher.id);
    const { row, result, payouts, adjustments } = this.compute(loaded, teacher, month);
    const first = firstDayOfMonth(month);
    const last = lastDayOfMonth(month);
    const [skippedLessons, firstMonth] = await Promise.all([
      this.skippedLessons(teacher.id, month, adjustments),
      this.earliestMonth(teacher.id),
    ]);
    const names = await this.namesOf([
      ...adjustments.filter((a) => a.givenByType === 'user').map((a) => a.givenById),
      ...adjustments.filter((a) => a.cancelledByType === 'user' && a.cancelledById).map((a) => a.cancelledById as string),
      ...payouts.filter((p) => p.recordedByType === 'user').map((p) => p.recordedById),
      ...payouts.filter((p) => p.cancelledByType === 'user' && p.cancelledById).map((p) => p.cancelledById as string),
    ]);
    return {
      ...row,
      month,
      today: loaded.today,
      running: result.running,
      lessons: result.counted.map((l) => ({
        lessonId: l.lessonId,
        date: l.date,
        startTime: l.startTime,
        courseId: l.courseId,
        courseName: l.courseName,
        came: l.came,
        amount: cents(l.amount),
      })),
      workPeriods: (loaded.periods.get(teacher.id) ?? [])
        .filter((p) => p.startedOn <= last && (p.endedOn === null || p.endedOn >= first))
        .sort((a, b) => a.startedOn.localeCompare(b.startedOn)),
      payouts: payouts.map((p) => this.toPayoutDto(p, names)),
      adjustments: adjustments.map((a) => this.toAdjustmentDto(a, names)),
      skippedLessons,
      firstMonth,
    };
  }

  /**
   * The month's lessons of this teacher that their day's 21:00 close found
   * without attendance: the rows the director's monthly report counts
   * (`AttendanceDayService.month`), so the two cannot disagree. Each says the
   * penalty it has now, if any. A teacher account gets none, like the penalties.
   */
  private async skippedLessons(teacherId: string, month: MonthKey, adjustments: SalaryAdjustment[]): Promise<SkippedLessonDto[]> {
    if (this.access.isTeacherAccount()) return [];
    const rows = await this.checks.find({
      where: { teacherId, onTime: false, date: Between(firstDayOfMonth(month), lastDayOfMonth(month)) },
      relations: { course: true },
      order: { date: 'ASC', startTime: 'ASC' },
    });
    const penalties = new Map(
      adjustments.filter((a) => a.checkId !== null && a.cancelledAt === null).map((a) => [a.checkId, a]),
    );
    return rows.map((c) => {
      const penalty = penalties.get(c.id);
      return {
        id: c.id,
        date: c.date,
        startTime: hhmm(c.startTime),
        endTime: hhmm(c.endTime),
        courseId: c.courseId,
        courseName: c.course?.name ?? '',
        filledAt: c.filledAt ? c.filledAt.toISOString() : null,
        penalty: penalty ? { id: penalty.id, amount: toNumber(penalty.amount) } : null,
      };
    });
  }

  private withPayout(detail: SalaryDetailDto, payoutId: string): SalaryPayoutResultDto {
    const payout = detail.payouts.find((p) => p.id === payoutId);
    if (!payout) throw new NotFoundException(msg('notFound.salaryPayout'));
    return { ...detail, payout };
  }

  private async namesOf(ids: string[]): Promise<Map<string, string>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return new Map();
    const users = await this.users.find({ where: { id: In(unique) }, select: { id: true, fullName: true } });
    return new Map(users.map((u) => [u.id, u.fullName]));
  }

  private toAdjustmentDto(a: SalaryAdjustment, names: Map<string, string>): SalaryAdjustmentDto {
    return {
      id: a.id,
      teacherId: a.teacherId,
      kind: a.kind,
      month: monthKeyOf(a.month),
      amount: toNumber(a.amount),
      reason: a.reason,
      // The copy made when it was given, so it reads the same after the group is deleted.
      lesson:
        a.lessonDate && a.lessonStartTime && a.lessonEndTime
          ? {
              date: a.lessonDate,
              startTime: hhmm(a.lessonStartTime),
              endTime: hhmm(a.lessonEndTime),
              courseName: a.lessonCourseName ?? '',
            }
          : null,
      givenByName: names.get(a.givenById) ?? null,
      createdAt: a.createdAt.toISOString(),
      cancelledAt: a.cancelledAt ? a.cancelledAt.toISOString() : null,
      cancelledByName: a.cancelledById ? (names.get(a.cancelledById) ?? null) : null,
      cancelReason: a.cancelReason,
    };
  }

  private toPayoutDto(p: SalaryPayout, names: Map<string, string>): SalaryPayoutDto {
    return {
      id: p.id,
      teacherId: p.teacherId,
      month: monthKeyOf(p.month),
      amount: toNumber(p.amount),
      paidOn: p.paidOn,
      paymentMethod: p.paymentMethod,
      notes: p.notes,
      recordedByName: names.get(p.recordedById) ?? null,
      createdAt: p.createdAt.toISOString(),
      cancelledAt: p.cancelledAt ? p.cancelledAt.toISOString() : null,
      cancelledByName: p.cancelledById ? (names.get(p.cancelledById) ?? null) : null,
      cancelReason: p.cancelReason,
    };
  }
}
