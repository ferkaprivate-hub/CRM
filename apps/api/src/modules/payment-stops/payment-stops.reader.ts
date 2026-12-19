import { Injectable } from '@nestjs/common';
import { In, IsNull, LessThanOrEqual } from 'typeorm';
import type { DateOnly, PaymentStopDto, PaymentTaskDto } from '@edu/contracts';
import { ClockService } from '../../common/services/clock.service';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import { Course, CourseSchedule, type Enrollment, PaymentStop, PaymentStopPeriod, type Task } from '../../database/entities';
import { type LateMonth, lateMonths } from '../finance/late-months';
import { PaymentTimelineService } from '../finance/payment-timeline.service';
import { scheduleStatus } from '../schedules/lesson-dates';
import { covers } from './stop-dates';

/** The only value of `ids`, or undefined when there are several: one student's timeline is cheaper than the centre's. */
const only = (ids: (string | null)[]): string | undefined => {
  const unique = new Set(ids);
  const [first] = unique;
  return unique.size === 1 && first ? first : undefined;
};

export const sumOwed = (late: LateMonth[]): number => late.reduce((sum, m) => sum + m.owed, 0);

/**
 * What the screens show of the payment stops, and which days somebody was
 * stopped on. Writes nothing: the rules are in `PaymentStopsService`.
 */
@Injectable()
export class PaymentStopsReader {
  private readonly stops: TenantRepository<PaymentStop>;
  private readonly periods: TenantRepository<PaymentStopPeriod>;
  private readonly courses: TenantRepository<Course>;
  private readonly schedules: TenantRepository<CourseSchedule>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly clock: ClockService,
    private readonly timelines: PaymentTimelineService,
  ) {
    this.stops = repos.forEntity(PaymentStop);
    this.periods = repos.forEntity(PaymentStopPeriod);
    this.courses = repos.forEntity(Course);
    this.schedules = repos.forEntity(CourseSchedule);
  }

  // ── Days ──────────────────────────────────────────────────────────────

  /** The enrolments of these groups that were stopped on a date, whether or not the case has ended since. */
  async stoppedOn(date: DateOnly, courseIds: string[]): Promise<Set<string>> {
    if (courseIds.length === 0) return new Set();
    const periods = await this.periods.find({
      where: { stoppedOn: LessThanOrEqual(date), stop: { courseId: In(courseIds) } },
      relations: { stop: true },
    });
    return new Set(periods.filter((p) => covers(p, date)).flatMap((p) => (p.stop?.enrollmentId ? [p.stop.enrollmentId] : [])));
  }

  /** Asks about one student's days without a query per day. */
  async stoppedDaysOf(studentId: string): Promise<(enrollmentId: string, date: DateOnly) => boolean> {
    const periods = await this.periods.find({ where: { stop: { studentId } }, relations: { stop: true } });
    return (enrollmentId, date) => periods.some((p) => p.stop?.enrollmentId === enrollmentId && covers(p, date));
  }

  // ── The group's and the student's pages ───────────────────────────────

  /**
   * The open case of each of these enrolments. The sum and the months are left
   * out, not zeroed, for a reader who may not see money.
   */
  async forEnrollments(enrollments: Enrollment[], seesMoney: boolean): Promise<Map<string, PaymentStopDto>> {
    const out = new Map<string, PaymentStopDto>();
    if (enrollments.length === 0) return out;
    const open = await this.stops.find({
      where: { enrollmentId: In(enrollments.map((e) => e.id)), endedOn: IsNull() },
      relations: { periods: true, extraBy: true },
    });
    if (open.length === 0) return out;
    const late = seesMoney ? await this.lateByEnrollment(open) : null;
    for (const stop of open) {
      const months = late?.get(stop.enrollmentId as string) ?? [];
      out.set(stop.enrollmentId as string, {
        ...this.stateOf(stop),
        reason: 'payment',
        ...(late ? { owed: sumOwed(months), months: months.map((m) => m.monthKey) } : {}),
      });
    }
    return out;
  }

  // ── The Tasks page ────────────────────────────────────────────────────

  /** The facts of the payment tasks among these, by task id. */
  async forTasks(tasks: Task[]): Promise<Map<string, PaymentTaskDto>> {
    const out = new Map<string, PaymentTaskDto>();
    const ids = tasks.filter((t) => t.kind === 'payment').map((t) => t.id);
    if (ids.length === 0) return out;
    const stops = await this.stops.find({
      where: { taskId: In(ids) },
      relations: { periods: true, extraBy: true, course: true },
    });
    const open = stops.filter((s) => s.endedOn === null);
    const [late, teachers] = await Promise.all([
      this.lateByEnrollment(open),
      this.teachersOf(open.flatMap((s) => (s.courseId ? [s.courseId] : []))),
    ]);
    for (const stop of stops) {
      const ended = stop.endedOn !== null;
      const months = late.get(stop.enrollmentId ?? '') ?? [];
      const { state, since, extraUntil, extraByName } = this.stateOf(stop);
      out.set(stop.taskId as string, {
        enrollmentId: stop.enrollmentId,
        courseId: stop.courseId,
        courseName: stop.course?.name ?? stop.courseName,
        teacherNames: ended ? stop.teacherNames : (teachers.get(stop.courseId ?? '') ?? []),
        owed: ended ? stop.owed : sumOwed(months),
        months: ended ? stop.owedMonths : months.map((m) => m.monthKey),
        state: ended ? 'ended' : state,
        since,
        extraUntil,
        extraByName,
        outcome: stop.outcome,
        endedOn: stop.endedOn,
      });
    }
    return out;
  }

  /** Who teaches each group: the teachers of its running schedules, else the group's own. */
  async teachersOf(courseIds: string[]): Promise<Map<string, string[]>> {
    const ids = [...new Set(courseIds)];
    const out = new Map<string, string[]>();
    if (ids.length === 0) return out;
    const [courses, schedules] = await Promise.all([
      this.courses.find({ where: { id: In(ids) }, relations: { teacher: true } }),
      this.schedules.find({ where: { courseId: In(ids) }, relations: { teacher: true }, order: { startDate: 'ASC' } }),
    ]);
    const today = this.clock.today();
    for (const course of courses) {
      const running = schedules
        .filter((s) => s.courseId === course.id && scheduleStatus(s, course, today) === 'running')
        .flatMap((s) => (s.teacher ? [s.teacher] : []));
      const teachers = running.length ? running : course.teacher ? [course.teacher] : [];
      out.set(course.id, [...new Set(teachers.map((t) => `${t.firstName} ${t.lastName}`.trim()))]);
    }
    return out;
  }

  /** What is late now for these cases' enrolments, oldest month first: the Debtors page's months. */
  private async lateByEnrollment(stops: PaymentStop[]): Promise<Map<string, LateMonth[]>> {
    if (stops.length === 0) return new Map();
    const today = this.clock.today();
    const timelines = await this.timelines.build({
      studentId: only(stops.map((s) => s.studentId)),
      courseId: only(stops.map((s) => s.courseId)),
    });
    return new Map(timelines.map((t) => [t.enrollmentId, lateMonths(t.entries, today)]));
  }

  private stateOf(stop: PaymentStop): Pick<PaymentStopDto, 'state' | 'since' | 'extraUntil' | 'extraByName'> {
    const periods = [...(stop.periods ?? [])].sort((a, b) => a.stoppedOn.localeCompare(b.stoppedOn));
    const last = periods[periods.length - 1];
    const stopped = last !== undefined && last.resumedOn === null;
    return {
      state: stopped ? 'stopped' : 'extraTime',
      since: last?.stoppedOn ?? stop.startedOn,
      extraUntil: stopped ? null : stop.extraUntil,
      extraByName: stopped ? null : (stop.extraBy?.fullName ?? null),
    };
  }
}
