import type { BillingType, DateOnly, MonthEntry, MonthKey, MonthStatus, TimelineSummary } from '@edu/contracts';
import {
  addMonths,
  datesOnWeekdays,
  daysInMonth,
  diffMonths,
  firstDayOfMonth,
  lastDayOfMonth,
  monthKeyOf,
  toAmount,
} from '@edu/core';

/**
 * The billing engine.
 *
 * Pure functions, no I/O, no clock, no locale. "Now" arrives as `currentMonthKey`
 * (and, where it matters, `today`) so the caller decides the timezone; the
 * browser and the API pass the same values and therefore agree on which months
 * are unpaid rather than upcoming.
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
  /**
   * An every-month discount starts with this month (its first day); null or
   * absent means from the first month billed. "Not the month they joined" is a
   * discount that starts the month after.
   */
  fromMonth?: string | null;
  discount?: TimelineDiscount | null;
}

export interface TimelineCourse {
  monthlyFee: number | string;
  startDate: DateOnly | null;
  endDate: DateOnly | null;
  /** Absent or `monthly`: the whole month. `daily`: by lessons, see `chargeForMonth`. */
  billingType?: BillingType | null;
  /** ISO weekdays (1 = Monday) a daily group meets on: what "the month's lessons" counts. */
  billingWeekdays?: readonly number[] | null;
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
  /**
   * The day the student left. A daily group bills up to it; a monthly one
   * ignores it, unless he left by a move (`endedByMove`).
   */
  endedOn?: DateOnly | null;
  /**
   * He came from another group by a move (work item #23). The month he joins
   * a group that had already started is split by lessons whatever the
   * centre's type: its price per lesson × its lessons from his first day.
   */
  startedByMove?: boolean | null;
  /**
   * He left for another group by a move. He is billed up to the day he left
   * in an Oylik centre too, so months he still owes stay owed (the owner's
   * decision 5), and that last month is split by lessons: the price per lesson
   * × the group's lessons up to and including that day.
   */
  endedByMove?: boolean | null;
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

export interface TimelineOptions {
  /**
   * The day of the month a fee falls due (a course centre's 5th), for a month
   * without a payment row and for a row saved without a due date (the owner's
   * decision of 2026-12-15). Absent: the month's last day, and such a row keeps
   * no due date.
   */
  dueDay?: number | null;
  /** Today. Together with `dueDay`, a month still wholly unpaid after its due date is `overdue`. */
  today?: DateOnly | null;
  /**
   * When the enrolment's first billed month falls due, if not on `dueDay`: a
   * course centre student who starts after the 5th owes their first month after
   * their 3rd lesson (the owner's decision of 2026-11-27), worked out by the
   * caller from the group's calendar.
   */
  firstMonthDueDate?: DateOnly | null;
  /**
   * The dates of this student's lessons in this group marked "to'lanmaydi",
   * one entry per lesson (a day with two such lessons appears twice). Only a
   * daily group reads them, and a moved student's split month.
   */
  unchargedDates?: readonly DateOnly[];
  /**
   * The group's real lessons in a month, one entry per lesson, for a moved
   * student's split month when the group has no lesson days ticked
   * (`splitLessonDates`). Worked out by the caller from the group's calendar.
   */
  lessonDates?: Readonly<Record<MonthKey, readonly DateOnly[]>>;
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

/** When a month's fee falls due: the given day of that month, or its last day. */
export function dueDateOf(monthKey: MonthKey, dueDay?: number | null): DateOnly {
  if (!dueDay) return lastDayOfMonth(monthKey);
  const day = Math.min(dueDay, daysInMonth(monthKey));
  return `${monthKey}-${String(day).padStart(2, '0')}`;
}

/** Whether a group bills by lessons. One with no weekdays has no lessons to count, so it bills monthly. */
export const billsDaily = (course: Pick<TimelineCourse, 'billingType' | 'billingWeekdays'>): boolean =>
  course.billingType === 'daily' && (course.billingWeekdays?.length ?? 0) > 0;

function discountsFor(
  enrollment: TimelineEnrollment,
  monthKey: MonthKey,
  studentDiscounts: readonly TimelineStudentDiscount[],
): TimelineStudentDiscount[] {
  return studentDiscounts.filter((sd) => {
    if (sd.studentId !== enrollment.studentId || sd.courseId !== enrollment.courseId) return false;
    if (sd.applyTo === 'all_months') {
      return !sd.fromMonth || monthKeyOf(sd.fromMonth) <= monthKey;
    }
    if (sd.applyTo === 'specific_month' && sd.targetMonth) {
      return monthKeyOf(sd.targetMonth) === monthKey;
    }
    return false;
  });
}

/** What one month is worth before anything is paid. */
export interface MonthCharge {
  /** The monthly fee it was derived from (the group's, or the student's own). */
  baseFee: number;
  discountAmount: number;
  discountName: string | null;
  /** What is billed: the fee (or a daily month's share of it) less discounts, never below zero. */
  amount: number;
  /** A daily month: lessons charged out of the month's lessons. Null for a monthly group. */
  lessons: { charged: number; total: number } | null;
}

/**
 * Which ends of a moved student's month are cut by the move, or null when
 * neither is: `joined` when he came into a group already running that month,
 * `left` when he left it that month. Only a group that does not bill by
 * lessons asks; one that does splits every month already.
 */
export function moveSplit(
  enrollment: TimelineEnrollment,
  course: Pick<TimelineCourse, 'startDate'>,
  monthKey: MonthKey,
): { joined: boolean; left: boolean } | null {
  const joined =
    Boolean(enrollment.startedByMove) &&
    monthKeyOf(enrollment.enrollmentDate) === monthKey &&
    (!course.startDate || enrollment.enrollmentDate > course.startDate);
  const left = Boolean(enrollment.endedByMove) && Boolean(enrollment.endedOn) && monthKeyOf(enrollment.endedOn as DateOnly) === monthKey;
  return joined || left ? { joined, left } : null;
}

/**
 * The lessons a moved student's month is split by (the owner's decision 1 of
 * 2026-12-17): the group's lesson days when it has any, else its real lessons
 * (`lessonDates`, from its schedules), else every day of the month (Boss's
 * assumption). Only those within the group's own dates count: "the lessons
 * that group has that month".
 */
export function splitLessonDates(
  course: Pick<TimelineCourse, 'startDate' | 'endDate' | 'billingWeekdays'>,
  monthKey: MonthKey,
  lessonDates: readonly DateOnly[] | null = null,
): DateOnly[] {
  const weekdays = course.billingWeekdays ?? [];
  let dates: DateOnly[];
  if (weekdays.length > 0) dates = datesOnWeekdays(monthKey, weekdays);
  else if (lessonDates && lessonDates.length > 0) dates = [...lessonDates].sort();
  else dates = Array.from({ length: daysInMonth(monthKey) }, (_, i) => `${monthKey}-${String(i + 1).padStart(2, '0')}`);
  return dates.filter((d) => (!course.startDate || d >= course.startDate) && (!course.endDate || d <= course.endDate));
}

/**
 * What a month is worth, from the fee, the discounts and — for a daily group —
 * the lessons.
 *
 * A daily month is the fee divided by the month's lessons (the group's
 * weekdays, counted across the whole month) times the lessons the student is
 * there for: from the later of their start and the group's, to the earlier of
 * the day they left and the group's end, less each lesson marked
 * "to'lanmaydi". A percent discount is taken of that share; a fixed sum comes
 * off in full (the owner's decision), never below zero.
 *
 * A moved student's month in a group that does not bill by lessons (an Oylik
 * centre, or a group with no lesson days) is split the same way, by
 * `splitLessonDates`, at the ends the move cut (`moveSplit`): the month he
 * joined counts from his first day, the month he left up to his last day,
 * from the month's start (an Oylik month is the whole month, whenever he
 * joined). `lessonDates` are the group's real lessons that month, for a group
 * with no lesson days.
 */
export function chargeForMonth(
  enrollment: TimelineEnrollment,
  course: TimelineCourse,
  monthKey: MonthKey,
  studentDiscounts: readonly TimelineStudentDiscount[] = [],
  unchargedDates: readonly DateOnly[] = [],
  lessonDates: readonly DateOnly[] | null = null,
): MonthCharge {
  const baseFee = resolveBaseFee(enrollment, course);

  let billable = baseFee;
  let lessons: MonthCharge['lessons'] = null;
  const split = billsDaily(course) ? null : moveSplit(enrollment, course, monthKey);
  if (billsDaily(course)) {
    const all = datesOnWeekdays(monthKey, course.billingWeekdays ?? []);
    let from = firstDayOfMonth(monthKey);
    for (const d of [enrollment.enrollmentDate, course.startDate]) if (d && d > from) from = d;
    let to = lastDayOfMonth(monthKey);
    for (const d of [enrollment.endedOn, course.endDate]) if (d && d < to) to = d;
    const present = all.filter((d) => d >= from && d <= to).length;
    const missed = unchargedDates.filter((d) => d >= from && d <= to).length;
    const charged = Math.max(0, present - missed);
    lessons = { charged, total: all.length };
    billable = Math.round((baseFee * charged) / all.length);
  } else if (split) {
    const all = splitLessonDates(course, monthKey, lessonDates);
    const from = split.joined ? enrollment.enrollmentDate : firstDayOfMonth(monthKey);
    const to = split.left ? (enrollment.endedOn as DateOnly) : lastDayOfMonth(monthKey);
    const present = all.filter((d) => d >= from && d <= to).length;
    const missed = unchargedDates.filter((d) => d >= from && d <= to).length;
    const charged = Math.max(0, present - missed);
    lessons = { charged, total: all.length };
    billable = all.length === 0 ? 0 : Math.round((baseFee * charged) / all.length);
  }

  const applicable = discountsFor(enrollment, monthKey, studentDiscounts);
  const discountAmount = Math.min(
    billable,
    applicable.reduce((sum, sd) => (sd.discount ? sum + computeDiscountAmount(billable, sd.discount) : sum), 0),
  );
  const names = applicable.map((sd) => sd.discount?.name).filter((n): n is string => Boolean(n));

  return {
    baseFee,
    discountAmount,
    discountName: names.length > 0 ? names.join(', ') : null,
    amount: billable - discountAmount,
    lessons,
  };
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
 * one are "virtual": they are computed by `chargeForMonth`, carry a null
 * `paymentId`, and are what the debtors view bills against.
 */
export function buildPaymentTimeline(
  enrollment: TimelineEnrollment,
  course: TimelineCourse | undefined | null,
  payments: readonly TimelinePayment[],
  currentMonthKey: MonthKey,
  studentDiscounts: readonly TimelineStudentDiscount[] = [],
  options: TimelineOptions = {},
): MonthEntry[] {
  if (!course) return [];

  const unchargedDates = options.unchargedDates ?? [];

  // Billing starts at the enrolment, or the course start if that is later.
  const enrollMonth = monthKeyOf(enrollment.enrollmentDate);
  const courseStartMonth = course.startDate ? monthKeyOf(course.startDate) : null;
  const startMonth =
    courseStartMonth && diffMonths(courseStartMonth, enrollMonth) > 0
      ? courseStartMonth
      : enrollMonth;

  // An open-ended course is only billed up to the present; a course with an end
  // date is projected to that end, which is what produces 'upcoming' months.
  // A daily group's student who has left is billed up to the month they left,
  // and so is one who left any group by a move.
  const courseEndMonth = course.endDate ? monthKeyOf(course.endDate) : null;
  let endMonth = courseEndMonth ?? currentMonthKey;
  const leftMonth =
    (billsDaily(course) || enrollment.endedByMove) && enrollment.endedOn ? monthKeyOf(enrollment.endedOn) : null;
  if (leftMonth && diffMonths(leftMonth, endMonth) < 0) endMonth = leftMonth;

  if (diffMonths(startMonth, endMonth) > 0) return [];

  const monthlyPayments = payments.filter(
    (p) =>
      p.studentId === enrollment.studentId &&
      p.courseId === enrollment.courseId &&
      p.paymentType === 'monthly',
  );

  // A month still wholly unpaid after its due date is overdue: a course
  // centre's, whose fee falls due on a day of the month and who is told so.
  const pastDue = (dueDate: DateOnly | null) =>
    Boolean(options.dueDay && options.today && dueDate && dueDate < options.today);
  // The first month may fall due later than the others (a mid-month start).
  const firstDue = (month: MonthKey): DateOnly | null =>
    month === startMonth && options.firstMonthDueDate ? options.firstMonthDueDate : null;

  const entries: MonthEntry[] = [];
  let cursor = startMonth;
  let count = 0;

  while (diffMonths(cursor, endMonth) <= 0 && count < MAX_TIMELINE_MONTHS) {
    const payment = monthlyPayments.find((p) => monthKeyOf(p.billingMonth) === cursor);
    const isFuture = diffMonths(cursor, currentMonthKey) > 0;
    const charge = chargeForMonth(
      enrollment,
      course,
      cursor,
      studentDiscounts,
      unchargedDates,
      options.lessonDates?.[cursor] ?? null,
    );

    if (payment) {
      const amount = toAmount(payment.amount);
      const amountPaid = toAmount(payment.amountPaid);
      // A row saved without a due date falls due on the centre's usual day, as a
      // month without a row does. Somewhere without a due day (a school) keeps null.
      const dueDate =
        firstDue(cursor) ?? payment.dueDate ?? (options.dueDay ? dueDateOf(cursor, options.dueDay) : null);
      let status = statusOf(payment);
      if (status === 'overdue' && firstDue(cursor) && !pastDue(dueDate)) status = 'unpaid';
      if (status === 'unpaid' && pastDue(dueDate)) status = 'overdue';
      // Nothing billed and nothing paid: not "unpaid", there is nothing to pay.
      if (amount === 0 && amountPaid === 0) status = 'free';
      entries.push({
        monthKey: cursor,
        status,
        amount,
        amountPaid,
        owed: Math.max(0, amount - amountPaid),
        overpaid: Math.max(0, amountPaid - amount),
        baseFee: charge.baseFee,
        discountAmount: charge.discountAmount,
        discountName: charge.discountName,
        lessons: charge.lessons,
        paymentId: payment.id,
        paymentMethod: payment.paymentMethod,
        dueDate,
      });
    } else if (!isFuture || courseEndMonth) {
      // A future month is only shown when the course has a known end date;
      // otherwise there is nothing to project onto and the timeline just stops.
      const dueDate = firstDue(cursor) ?? dueDateOf(cursor, options.dueDay);
      // A month that costs nothing (a fee of 0, a full scholarship, a 100%
      // discount) is neither paid nor unpaid: there is nothing to pay.
      const status: MonthStatus = isFuture
        ? 'upcoming'
        : charge.amount === 0
          ? 'free'
          : pastDue(dueDate)
            ? 'overdue'
            : 'unpaid';
      entries.push({
        monthKey: cursor,
        status,
        amount: charge.amount,
        amountPaid: 0,
        owed: charge.amount,
        overpaid: 0,
        baseFee: charge.baseFee,
        discountAmount: charge.discountAmount,
        discountName: charge.discountName,
        lessons: charge.lessons,
        paymentId: null,
        paymentMethod: null,
        dueDate,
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
    free: 0,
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
    else if (e.status === 'free') summary.free++;

    summary.totalOwed += e.owed;
    summary.totalBilled += e.amount;
    summary.totalPaid += e.amountPaid;
    summary.totalDiscount += e.discountAmount;
  }

  return summary;
}
