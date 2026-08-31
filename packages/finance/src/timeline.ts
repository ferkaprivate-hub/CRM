import type { DateOnly, MonthEntry, MonthKey, MonthStatus, TimelineSummary } from '@edu/contracts';
import { addMonths, diffMonths, lastDayOfMonth, monthKeyOf, toAmount } from '@edu/core';

/**
 * The billing engine.
 *
 * Pure functions, no I/O, no clock, no locale. "Now" arrives as `currentMonthKey`
 * so the caller decides the timezone; the browser and the API pass the same
 * value and therefore agree on which months are unpaid rather than upcoming.
 *
 * Inputs are declared structurally and minimally so a TypeORM entity, a plain
 * row and a test fixture all satisfy them without conversion.
 */

/** The maximum months a single enrolment can expand to. */
export const MAX_TIMELINE_MONTHS = 120;

export interface TimelineDiscount {
  name: string;
  type: 'amount' | 'percent';
  value: number | string;
}

export interface TimelineStudentDiscount {
  studentId: string;
  courseId: string;
  applyTo: 'all_months' | 'specific_month';
  targetMonth: string | null;
  discount?: TimelineDiscount | null;
}

export interface TimelineCourse {
  monthlyFee: number | string;
  startDate: DateOnly | null;
  endDate: DateOnly | null;
}

export interface TimelineEnrollment {
  studentId: string;
  courseId: string;
  enrollmentDate: DateOnly;
  /**
   * Null (not 0) means "no override, use the course fee".
   *
   * The original code wrote `Number(fee) || course.monthly_fee`, which treats a
   * legitimate fee of 0 as absent and bills a full-scholarship student the full
   * amount. Nullable plus `??` is what makes zero expressible.
   */
  individualMonthlyFee: number | string | null;
}

export interface TimelinePayment {
  id: string;
  studentId: string;
  courseId: string;
  amount: number | string;
  amountPaid: number | string;
  billingMonth: string;
  dueDate: DateOnly | null;
  status: 'pending' | 'partial' | 'paid' | 'overdue';
  paymentType: 'monthly' | 'one_time';
  paymentMethod: string | null;
}

/** Value of one discount against a base fee, in whole so'm. */
export function computeDiscountAmount(baseFee: number, discount: TimelineDiscount): number {
  const value = toAmount(discount.value);
  if (discount.type === 'percent') {
    return Math.round((baseFee * value) / 100);
  }
  // A fixed discount can never exceed what is owed.
  return Math.min(value, baseFee);
}

/** The fee a month is billed at before discounts. */
export function resolveBaseFee(enrollment: TimelineEnrollment, course: TimelineCourse): number {
  const override = enrollment.individualMonthlyFee;
  return override === null || override === undefined
    ? toAmount(course.monthlyFee)
    : toAmount(override);
}

function statusOf(payment: TimelinePayment): MonthStatus {
  if (payment.status === 'paid') return 'paid';
  if (payment.status === 'partial') return 'partial';
  if (payment.status === 'overdue') return 'overdue';
  return 'unpaid';
}

/**
 * Expand one enrolment into a month-by-month billing history.
 *
 * Months with a `payments` row report that row's real figures. Months without
 * one are "virtual": they are computed from the fee and discounts, carry a null
 * `paymentId`, and are what the debtors view bills against.
 */
export function buildPaymentTimeline(
  enrollment: TimelineEnrollment,
  course: TimelineCourse | undefined | null,
  payments: readonly TimelinePayment[],
  currentMonthKey: MonthKey,
  studentDiscounts: readonly TimelineStudentDiscount[] = [],
): MonthEntry[] {
  if (!course) return [];

  const baseFee = resolveBaseFee(enrollment, course);

  // Billing starts at the enrolment, or the course start if that is later.
  const enrollMonth = monthKeyOf(enrollment.enrollmentDate);
  const courseStartMonth = course.startDate ? monthKeyOf(course.startDate) : null;
  const startMonth =
    courseStartMonth && diffMonths(courseStartMonth, enrollMonth) > 0
      ? courseStartMonth
      : enrollMonth;

  // An open-ended course is only billed up to the present; a course with an end
  // date is projected to that end, which is what produces 'upcoming' months.
  const courseEndMonth = course.endDate ? monthKeyOf(course.endDate) : null;
  const endMonth = courseEndMonth ?? currentMonthKey;

  if (diffMonths(startMonth, endMonth) > 0) return [];

  const monthlyPayments = payments.filter(
    (p) =>
      p.studentId === enrollment.studentId &&
      p.courseId === enrollment.courseId &&
      p.paymentType === 'monthly',
  );

  const applicableTo = (monthKey: MonthKey) =>
    studentDiscounts.filter((sd) => {
      if (sd.studentId !== enrollment.studentId || sd.courseId !== enrollment.courseId) {
        return false;
      }
      if (sd.applyTo === 'all_months') return true;
      if (sd.applyTo === 'specific_month' && sd.targetMonth) {
        return monthKeyOf(sd.targetMonth) === monthKey;
      }
      return false;
    });

  const entries: MonthEntry[] = [];
  let cursor = startMonth;
  let count = 0;

  while (diffMonths(cursor, endMonth) <= 0 && count < MAX_TIMELINE_MONTHS) {
    const payment = monthlyPayments.find((p) => monthKeyOf(p.billingMonth) === cursor);
    const isFuture = diffMonths(cursor, currentMonthKey) > 0;

    const applicable = applicableTo(cursor);
    const discountAmount = applicable.reduce(
      (sum, sd) => (sd.discount ? sum + computeDiscountAmount(baseFee, sd.discount) : sum),
      0,
    );
    const effectiveFee = Math.max(0, baseFee - discountAmount);
    const discountNames = applicable
      .map((sd) => sd.discount?.name)
      .filter((n): n is string => Boolean(n));
    const discountName = discountNames.length > 0 ? discountNames.join(', ') : null;

    if (payment) {
      const amount = toAmount(payment.amount);
      const amountPaid = toAmount(payment.amountPaid);
      entries.push({
        monthKey: cursor,
        status: statusOf(payment),
        amount,
        amountPaid,
        owed: amount - amountPaid,
        baseFee,
        discountAmount,
        discountName,
        paymentId: payment.id,
        paymentMethod: payment.paymentMethod,
        dueDate: payment.dueDate,
      });
    } else if (!isFuture || courseEndMonth) {
      // A future month is only shown when the course has a known end date;
      // otherwise there is nothing to project onto and the timeline just stops.
      entries.push({
        monthKey: cursor,
        status: isFuture ? 'upcoming' : 'unpaid',
        amount: effectiveFee,
        amountPaid: 0,
        owed: effectiveFee,
        baseFee,
        discountAmount,
        discountName,
        paymentId: null,
        paymentMethod: null,
        dueDate: lastDayOfMonth(cursor),
      });
    }

    cursor = addMonths(cursor, 1);
    count++;
  }

  return entries;
}

export function summarizeTimeline(entries: readonly MonthEntry[]): TimelineSummary {
  const summary: TimelineSummary = {
    paid: 0,
    partial: 0,
    unpaid: 0,
    overdue: 0,
    upcoming: 0,
    totalOwed: 0,
    totalBilled: 0,
    totalPaid: 0,
    totalDiscount: 0,
  };

  for (const e of entries) {
    if (e.status === 'paid') summary.paid++;
    else if (e.status === 'partial') summary.partial++;
    else if (e.status === 'unpaid') summary.unpaid++;
    else if (e.status === 'overdue') summary.overdue++;
    else if (e.status === 'upcoming') summary.upcoming++;

    summary.totalOwed += e.owed;
    summary.totalBilled += e.amount;
    summary.totalPaid += e.amountPaid;
    summary.totalDiscount += e.discountAmount;
  }

  return summary;
}
