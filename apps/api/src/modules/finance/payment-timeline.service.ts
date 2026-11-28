import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import {
  billsDaily,
  buildPaymentTimeline,
  chargeForMonth,
  dueDateOf,
  summarizeTimeline,
  type TimelineOptions,
  type TimelineStudentDiscount,
} from '@edu/finance';
import {
  type BillingType,
  type BillingTypePreviewDto,
  CENTRE_DUE_DAY,
  type DateOnly,
  type MonthEntry,
  type MonthKey,
  type TimelineSummary,
} from '@edu/contracts';
import { addMonths, datesOnWeekdays, monthKeyOf } from '@edu/core';
import { LessonCalendarService } from '../schedules/lesson-calendar.service';

/** A calendar date `days` later; UTC arithmetic on a plain date, so no zone can shift it. */
function addDays(date: DateOnly, days: number): DateOnly {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
import { ClockService } from '../../common/services/clock.service';
import { TenantContext } from '../../common/tenant/tenant-context';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Payment, Settings } from '../../database/entities';
import type { Course, StudentDiscount } from '../../database/entities';
import { BillingTypeService } from './billing-type.service';
import { pairKey, TimelineInputLoader, type TimelineInputs } from './timeline-input.loader';

/** Which recorded months `recalculate` works out again, and how. */
export interface RecalculateScope {
  /** That month and later only. */
  fromMonth?: MonthKey;
  /** That one month only. */
  onlyMonth?: MonthKey;
  /**
   * Every group, Oylik ones included. Without it only groups billed by lessons
   * are touched: an Oylik row is what was agreed when it was recorded.
   */
  everyGroup?: boolean;
  /** Work it out as if the centre billed this way (a switch, or its preview). */
  billingType?: BillingType;
  /** Count what would change and write nothing. */
  dryRun?: boolean;
}

export interface EnrollmentTimeline {
  enrollmentId: string;
  studentId: string;
  courseId: string;
  courseName: string;
  entries: MonthEntry[];
  summary: TimelineSummary;
}

/**
 * Runs the pure engine against database rows.
 *
 * All the impurity — the clock, the queries, which kind of organization this
 * is — lives here, so `@edu/finance` stays a set of functions that can be run
 * over a fixture.
 *
 * A course centre's fee falls due on the 5th and is overdue after it; a
 * school's falls due on the month's last day and is never marked overdue
 * here, as before.
 */
@Injectable()
export class PaymentTimelineService {
  private readonly payments;
  private readonly settings;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly loader: TimelineInputLoader,
    private readonly clock: ClockService,
    private readonly tenant: TenantContext,
    private readonly billing: BillingTypeService,
    // The lesson calendar lives in the schedules module, which itself uses this
    // service; it is looked up when first needed rather than imported.
    private readonly moduleRef: ModuleRef,
  ) {
    this.payments = repos.forEntity(Payment);
    this.settings = repos.forEntity(Settings);
  }

  private get isCentre(): boolean {
    return this.tenant.orgType === 'course_center';
  }

  /** The day a month's fee falls due in this organization. */
  dueDateFor(monthKey: MonthKey): DateOnly {
    return dueDateOf(monthKey, this.isCentre ? CENTRE_DUE_DAY : null);
  }

  private options(unchargedDates: DateOnly[] = [], firstMonthDueDate: DateOnly | null = null): TimelineOptions {
    return this.isCentre
      ? { dueDay: CENTRE_DUE_DAY, today: this.clock.today(), unchargedDates, firstMonthDueDate }
      : { unchargedDates };
  }

  /**
   * A course centre student who starts after the 5th owes their first month
   * after their 3rd lesson, not on the 5th that has already passed (the
   * owner's decision of 2026-11-27): "they pay, then study", with three
   * lessons' grace for someone who joins mid-month. The lessons are the
   * group's real ones (`LessonCalendarService`, a moved lesson on its new
   * day), held whether or not the student came; a group with no schedule
   * counts its lesson days, and one with neither falls due on the start day.
   * The month is owed from the day after that date.
   */
  private async firstMonthDues(inputs: TimelineInputs): Promise<Map<string, DateOnly>> {
    const dues = new Map<string, DateOnly>();
    if (!this.isCentre) return dues;
    const needs: { id: string; courseId: string; start: DateOnly }[] = [];
    for (const e of inputs.enrollments) {
      const course = inputs.coursesById.get(e.courseId);
      if (!course) continue;
      const start = course.startDate && course.startDate > e.enrollmentDate ? course.startDate : e.enrollmentDate;
      if (Number(start.slice(8, 10)) > CENTRE_DUE_DAY) needs.push({ id: e.id, courseId: e.courseId, start });
    }
    if (needs.length === 0) return dues;

    const starts = needs.map((n) => n.start).sort();
    const calendar = this.moduleRef.get(LessonCalendarService, { strict: false });
    const { lessons } = await calendar.between(starts[0], addDays(starts[starts.length - 1], 70), [
      ...new Set(needs.map((n) => n.courseId)),
    ]);
    const byCourse = new Map<string, DateOnly[]>();
    for (const l of lessons) {
      const list = byCourse.get(l.courseId) ?? [];
      list.push(l.date);
      byCourse.set(l.courseId, list);
    }
    for (const list of byCourse.values()) list.sort();

    for (const need of needs) {
      let third = (byCourse.get(need.courseId) ?? []).filter((d) => d >= need.start)[2];
      if (!third) {
        const weekdays = inputs.coursesById.get(need.courseId)?.billingWeekdays ?? [];
        const month = monthKeyOf(need.start);
        third = [month, addMonths(month, 1), addMonths(month, 2)]
          .flatMap((m) => datesOnWeekdays(m, weekdays))
          .filter((d) => d >= need.start)[2];
      }
      dues.set(need.id, third ?? need.start);
    }
    return dues;
  }

  /** Discounts carry a relation; the engine wants a flat structural shape. */
  private toEngineDiscounts(rows: StudentDiscount[] | undefined): TimelineStudentDiscount[] {
    return (rows ?? []).map((sd) => ({
      studentId: sd.studentId,
      courseId: sd.courseId,
      applyTo: sd.applyTo,
      targetMonth: sd.targetMonth,
      fromMonth: sd.fromMonth,
      discount: sd.discount
        ? { name: sd.discount.name, type: sd.discount.type, value: sd.discount.value }
        : null,
    }));
  }

  private expand(
    inputs: TimelineInputs,
    currentMonthKey: MonthKey,
    firstDues: Map<string, DateOnly> = new Map(),
  ): EnrollmentTimeline[] {
    return inputs.enrollments.map((enrollment) => {
      const key = pairKey(enrollment.studentId, enrollment.courseId);
      const course = inputs.coursesById.get(enrollment.courseId);
      const entries = buildPaymentTimeline(
        enrollment,
        course,
        inputs.paymentsByPair.get(key) ?? [],
        currentMonthKey,
        this.toEngineDiscounts(inputs.discountsByPair.get(key)),
        this.options(inputs.unchargedByPair.get(key), firstDues.get(enrollment.id) ?? null),
      );
      return {
        enrollmentId: enrollment.id,
        studentId: enrollment.studentId,
        courseId: enrollment.courseId,
        courseName: course?.name ?? 'Unknown group',
        entries,
        summary: summarizeTimeline(entries),
      };
    });
  }

  /** Timelines for every enrolment matching the filter (see the loader for which). */
  async build(
    filter: { studentId?: string; courseId?: string } = {},
    monthKey?: MonthKey,
  ): Promise<EnrollmentTimeline[]> {
    const inputs = await this.loader.load(filter);
    return this.expand(inputs, monthKey ?? this.clock.currentMonthKey(), await this.firstMonthDues(inputs));
  }

  /**
   * What a single month should be billed at, whether or not a payments row
   * exists yet. This is what lets the server materialise a virtual month with
   * the right discounted figure instead of the client guessing.
   */
  async resolveMonth(
    studentId: string,
    courseId: string,
    monthKey: MonthKey,
  ): Promise<MonthEntry | null> {
    const timelines = await this.build({ studentId, courseId }, monthKey);
    for (const t of timelines) {
      const hit = t.entries.find((e) => e.monthKey === monthKey);
      if (hit) return hit;
    }
    return null;
  }

  /**
   * Bring recorded months back in line with what they are worth now.
   *
   * A Kunlik month changes after it is recorded: a lesson is marked
   * "to'lanmaydi", the student leaves, the fee or the lesson days change. The
   * payment row keeps what was handed over and takes the new amount, so the
   * difference shows — still owed, or "ortiqcha to'langan" when the amount
   * fell under what was paid (staff settle that by hand, the owner's
   * decision). Oylik groups are left alone unless `everyGroup` says otherwise,
   * which only switching the centre between Oylik and Kunlik does.
   *
   * Returns how many months changed (or would, on a dry run) and for how many
   * students.
   */
  async recalculate(
    filter: { studentId?: string; courseId?: string },
    scope: RecalculateScope = {},
  ): Promise<{ months: number; students: number }> {
    const inputs = await this.loader.load(filter, { billingType: scope.billingType });
    const currentMonth = this.clock.currentMonthKey();
    let changed = 0;
    const students = new Set<string>();

    for (const enrollment of inputs.enrollments) {
      const course = inputs.coursesById.get(enrollment.courseId);
      if (!course || (!scope.everyGroup && !billsDaily(course))) continue;
      const key = pairKey(enrollment.studentId, enrollment.courseId);
      const discounts = this.toEngineDiscounts(inputs.discountsByPair.get(key));
      const uncharged = inputs.unchargedByPair.get(key) ?? [];

      for (const row of inputs.paymentsByPair.get(key) ?? []) {
        if (row.paymentType !== 'monthly') continue;
        const month = monthKeyOf(row.billingMonth);
        if (scope.onlyMonth && month !== scope.onlyMonth) continue;
        if (scope.fromMonth && month < scope.fromMonth) continue;

        const amount = chargeForMonth(enrollment, course, month, discounts, uncharged).amount;
        if (amount === Number(row.amount)) continue;
        changed++;
        students.add(enrollment.studentId);
        if (scope.dryRun) continue;
        const paid = Number(row.amountPaid);
        await this.payments.update(row.id, {
          amount,
          status: PaymentTimelineService.statusFor(amount, paid, month, currentMonth),
          paidAt: paid >= amount ? (row.paidAt ?? new Date()) : null,
        } as Partial<Payment>);
      }
    }
    return { months: changed, students: students.size };
  }

  /** What switching the centre to `billingType` would rewrite. Writes nothing. */
  async previewBillingType(billingType: BillingType): Promise<BillingTypePreviewDto> {
    if ((await this.billing.current()) === billingType) return { billingType, months: 0, students: 0 };
    return { billingType, ...(await this.recalculate({}, { everyGroup: true, billingType, dryRun: true })) };
  }

  /**
   * Switch the whole centre between Oylik and Kunlik and work every recorded
   * month out again under it, past ones included (the owner's decision). Each
   * row keeps what was paid, so the difference shows as still owed or
   * "ortiqcha to'langan". The settings row is locked first, so two switches
   * cannot interleave.
   */
  async switchBillingType(
    billingType: BillingType,
  ): Promise<{ from: BillingType; billingType: BillingType; months: number; students: number }> {
    const row = await this.settings.createQueryBuilder('s').setLock('pessimistic_write').getOne();
    const from = row?.billingType ?? 'monthly';
    if (from === billingType) return { from, billingType, months: 0, students: 0 };
    if (row) await this.settings.update(row.id, { billingType } as Partial<Settings>);
    else await this.settings.save(this.settings.create({ billingType } as Partial<Settings>));
    return { from, billingType, ...(await this.recalculate({}, { everyGroup: true, billingType })) };
  }

  /** A row's status from its two amounts. Shared with recording a payment. */
  static statusFor(amount: number, amountPaid: number, month: MonthKey, currentMonth: MonthKey): Payment['status'] {
    if (amountPaid >= amount && (amount > 0 || amountPaid > 0)) return 'paid';
    if (amountPaid > 0) return 'partial';
    return month < currentMonth ? 'overdue' : 'pending';
  }

  /** Whether a group bills by lessons now: the centre bills Kunlik and the group has lesson days. */
  isDaily(course: Pick<Course, 'billingWeekdays'>): Promise<boolean> {
    return this.billing.isDaily(course);
  }
}
