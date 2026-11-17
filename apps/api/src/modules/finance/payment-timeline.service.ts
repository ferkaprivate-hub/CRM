import { Injectable } from '@nestjs/common';
import {
  billsDaily,
  buildPaymentTimeline,
  chargeForMonth,
  dueDateOf,
  summarizeTimeline,
  type TimelineOptions,
  type TimelineStudentDiscount,
} from '@edu/finance';
import { CENTRE_DUE_DAY, type DateOnly, type MonthEntry, type MonthKey, type TimelineSummary } from '@edu/contracts';
import { monthKeyOf } from '@edu/core';
import { ClockService } from '../../common/services/clock.service';
import { TenantContext } from '../../common/tenant/tenant-context';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Payment } from '../../database/entities';
import type { Course, StudentDiscount } from '../../database/entities';
import { pairKey, TimelineInputLoader, type TimelineInputs } from './timeline-input.loader';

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

  constructor(
    repos: TenantRepositoryFactory,
    private readonly loader: TimelineInputLoader,
    private readonly clock: ClockService,
    private readonly tenant: TenantContext,
  ) {
    this.payments = repos.forEntity(Payment);
  }

  private get isCentre(): boolean {
    return this.tenant.orgType === 'course_center';
  }

  /** The day a month's fee falls due in this organization. */
  dueDateFor(monthKey: MonthKey): DateOnly {
    return dueDateOf(monthKey, this.isCentre ? CENTRE_DUE_DAY : null);
  }

  private options(unchargedDates: DateOnly[] = []): TimelineOptions {
    return this.isCentre
      ? { dueDay: CENTRE_DUE_DAY, today: this.clock.today(), unchargedDates }
      : { unchargedDates };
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

  private expand(inputs: TimelineInputs, currentMonthKey: MonthKey): EnrollmentTimeline[] {
    return inputs.enrollments.map((enrollment) => {
      const key = pairKey(enrollment.studentId, enrollment.courseId);
      const course = inputs.coursesById.get(enrollment.courseId);
      const entries = buildPaymentTimeline(
        enrollment,
        course,
        inputs.paymentsByPair.get(key) ?? [],
        currentMonthKey,
        this.toEngineDiscounts(inputs.discountsByPair.get(key)),
        this.options(inputs.unchargedByPair.get(key)),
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
    return this.expand(inputs, monthKey ?? this.clock.currentMonthKey());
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
   * Bring recorded Kunlik months back in line with what they are worth now.
   *
   * A Kunlik month changes after it is recorded: a lesson is marked
   * "to'lanmaydi", the student leaves, the fee or the weekdays change. The
   * payment row keeps what was handed over and takes the new amount, so the
   * difference shows — still owed, or "ortiqcha to'langan" when the amount
   * fell under what was paid (staff settle that by hand, the owner's
   * decision). Monthly groups are left alone: their rows are what was agreed.
   *
   * `fromMonth` limits it to that month and later; `onlyMonth` to one month.
   * Returns how many rows changed.
   */
  async recalculate(
    filter: { studentId?: string; courseId?: string },
    scope: { fromMonth?: MonthKey; onlyMonth?: MonthKey } = {},
  ): Promise<number> {
    const inputs = await this.loader.load(filter);
    const currentMonth = this.clock.currentMonthKey();
    let changed = 0;

    for (const enrollment of inputs.enrollments) {
      const course = inputs.coursesById.get(enrollment.courseId);
      if (!course || !billsDaily(course)) continue;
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
        const paid = Number(row.amountPaid);
        await this.payments.update(row.id, {
          amount,
          status: PaymentTimelineService.statusFor(amount, paid, month, currentMonth),
          paidAt: paid >= amount ? (row.paidAt ?? new Date()) : null,
        } as Partial<Payment>);
        changed++;
      }
    }
    return changed;
  }

  /** A row's status from its two amounts. Shared with recording a payment. */
  static statusFor(amount: number, amountPaid: number, month: MonthKey, currentMonth: MonthKey): Payment['status'] {
    if (amountPaid >= amount && (amount > 0 || amountPaid > 0)) return 'paid';
    if (amountPaid > 0) return 'partial';
    return month < currentMonth ? 'overdue' : 'pending';
  }

  /** For callers holding entities rather than ids. */
  static isDaily(course: Pick<Course, 'billingType' | 'billingWeekdays'>): boolean {
    return billsDaily(course);
  }
}
