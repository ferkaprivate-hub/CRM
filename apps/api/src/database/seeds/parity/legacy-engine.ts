/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * The PRE-REWRITE browser billing engine, copied verbatim from
 * `apps/web/src/lib/paymentTimeline.ts`.
 *
 * Only the two import lines were changed, because neither survives outside the
 * web app:
 *   - the `@/types/database` import was types-only, so it erased at runtime and
 *     is replaced by `any` here;
 *   - `getMonthKey` from `@/lib/format` is reproduced below, unchanged.
 *
 * Nothing else is edited. The point of this file is to be the *old* answer, so
 * that any difference the parity script reports is a real behavioural change in
 * the rewrite rather than an artefact of rewriting the comparison.
 *
 * Throwaway: delete together with the parity script once the finance cutover is
 * verified.
 */

export type MonthStatus = 'paid' | 'partial' | 'unpaid' | 'overdue' | 'upcoming' | 'not_enrolled';

export interface MonthEntry {
  monthKey: string;
  monthLabel: string;
  status: MonthStatus;
  amount: number;
  amountPaid: number;
  owed: number;
  baseFee: number;
  discountAmount: number;
  discountName: string | null;
  paymentId: string | null;
  paymentMethod: string | null;
  dueDate: string | null;
}

// Verbatim from apps/web/src/lib/format.ts
function getMonthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function monthLabel(key: string): string {
  return new Date(key + '-01').toLocaleDateString('en-US', { year: 'numeric', month: 'long' });
}

function addMonths(key: string, delta: number): string {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return getMonthKey(d);
}

function diffMonths(a: string, b: string): number {
  const [ay, am] = a.split('-').map(Number);
  const [by, bm] = b.split('-').map(Number);
  return (ay - by) * 12 + (am - bm);
}

function lastDayOfMonth(key: string): string {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m, 0);
  return d.toISOString().slice(0, 10);
}

function computeDiscountAmount(baseFee: number, discount: any): number {
  if (discount.type === 'percent') {
    return Math.round((baseFee * discount.value) / 100);
  }
  return Math.min(discount.value, baseFee);
}

export function buildPaymentTimeline(
  enrollment: any,
  course: any | undefined,
  payments: any[],
  currentMonthKey: string,
  studentDiscounts: any[] = [],
): MonthEntry[] {
  if (!course) return [];

  const baseFee = Number(enrollment.individual_monthly_fee) || Number(course.monthly_fee);

  const enrollMonth = enrollment.enrollment_date.slice(0, 7);
  const courseStartMonth = course.start_date ? course.start_date.slice(0, 7) : null;
  let startMonth = enrollMonth;
  if (courseStartMonth && diffMonths(courseStartMonth, startMonth) > 0) {
    startMonth = courseStartMonth;
  }

  const courseEndMonth = course.end_date ? course.end_date.slice(0, 7) : null;
  const endMonth = courseEndMonth ?? currentMonthKey;

  if (diffMonths(startMonth, endMonth) > 0) return [];

  const monthlyPayments = payments.filter(
    (p) =>
      p.student_id === enrollment.student_id &&
      p.course_id === enrollment.course_id &&
      p.payment_type === 'monthly',
  );

  const entries: MonthEntry[] = [];
  let cursor = startMonth;
  let count = 0;
  const maxMonths = 120;

  while (diffMonths(cursor, endMonth) <= 0 && count < maxMonths) {
    const payment = monthlyPayments.find((p) => p.billing_month.slice(0, 7) === cursor);
    const isFuture = diffMonths(cursor, currentMonthKey) > 0;

    const applicable = studentDiscounts.filter((sd) => {
      if (sd.student_id !== enrollment.student_id || sd.course_id !== enrollment.course_id) return false;
      if (sd.apply_to === 'all_months') return true;
      if (sd.apply_to === 'specific_month' && sd.target_month) {
        return sd.target_month.slice(0, 7) === cursor;
      }
      return false;
    });

    const totalDiscount = applicable.reduce((sum, sd) => {
      const d = sd.discount;
      return d ? sum + computeDiscountAmount(baseFee, d) : sum;
    }, 0);
    const effectiveFee = Math.max(0, baseFee - totalDiscount);
    const discountNames = applicable.map((sd) => sd.discount?.name).filter(Boolean) as string[];
    const dueDate = lastDayOfMonth(cursor);

    if (payment) {
      const owed = Number(payment.amount) - Number(payment.amount_paid);
      let status: MonthStatus;
      if (payment.status === 'paid') status = 'paid';
      else if (payment.status === 'partial') status = 'partial';
      else if (payment.status === 'overdue') status = 'overdue';
      else status = 'unpaid';

      entries.push({
        monthKey: cursor,
        monthLabel: monthLabel(cursor),
        status,
        amount: Number(payment.amount),
        amountPaid: Number(payment.amount_paid),
        owed,
        baseFee,
        discountAmount: totalDiscount,
        discountName: discountNames.length > 0 ? discountNames.join(', ') : null,
        paymentId: payment.id,
        paymentMethod: payment.payment_method,
        dueDate: payment.due_date,
      });
    } else if (isFuture) {
      if (courseEndMonth) {
        entries.push({
          monthKey: cursor,
          monthLabel: monthLabel(cursor),
          status: 'upcoming',
          amount: effectiveFee,
          amountPaid: 0,
          owed: effectiveFee,
          baseFee,
          discountAmount: totalDiscount,
          discountName: discountNames.length > 0 ? discountNames.join(', ') : null,
          paymentId: null,
          paymentMethod: null,
          dueDate,
        });
      }
    } else {
      entries.push({
        monthKey: cursor,
        monthLabel: monthLabel(cursor),
        status: 'unpaid',
        amount: effectiveFee,
        amountPaid: 0,
        owed: effectiveFee,
        baseFee,
        discountAmount: totalDiscount,
        discountName: discountNames.length > 0 ? discountNames.join(', ') : null,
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

export function summarizeTimeline(entries: MonthEntry[]) {
  const paid = entries.filter((e) => e.status === 'paid').length;
  const partial = entries.filter((e) => e.status === 'partial').length;
  const unpaid = entries.filter((e) => e.status === 'unpaid').length;
  const overdue = entries.filter((e) => e.status === 'overdue').length;
  const upcoming = entries.filter((e) => e.status === 'upcoming').length;
  const totalOwed = entries.reduce((sum, e) => sum + e.owed, 0);
  const totalBilled = entries.reduce((sum, e) => sum + e.amount, 0);
  const totalPaid = entries.reduce((sum, e) => sum + e.amountPaid, 0);
  const totalDiscount = entries.reduce((sum, e) => sum + e.discountAmount, 0);

  return { paid, partial, unpaid, overdue, upcoming, totalOwed, totalBilled, totalPaid, totalDiscount };
}
