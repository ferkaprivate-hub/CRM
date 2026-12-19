import type { DateOnly, MonthEntry, MonthKey, TimelineBalance } from '@edu/contracts';
import { lastDayOfMonth } from '@edu/core';

/**
 * What a student owes, and what a centre expects: the two questions every
 * screen's totals ask of a timeline. Both are answered here only, so the
 * Debtors page, a student's page, a group's page and the dashboard agree.
 */

/**
 * A month is late (and so is money owed) once something is still unpaid after
 * its due date: at a course centre the 5th, or a late starter's 3rd lesson; a
 * month with no due date of its own (a school's recorded one) on its last day.
 * A month still to come is never owed.
 */
export function isLate(
  entry: Pick<MonthEntry, 'monthKey' | 'owed' | 'status' | 'dueDate'>,
  today: DateOnly,
): boolean {
  return entry.owed > 0 && entry.status !== 'upcoming' && (entry.dueDate ?? lastDayOfMonth(entry.monthKey)) < today;
}

/**
 * Billed, paid and outstanding of one enrolment, as a student's page shows them.
 *
 * - `outstanding`: what is late, which is exactly what Debtors' "Total" lists.
 * - `paid`: everything handed over, a month paid ahead included.
 * - `billed`: what has fallen due so far, plus what was paid ahead. So
 *   billed = paid + outstanding − overpaid, always: a month not due yet is in
 *   none of the three until somebody pays for it.
 */
export function balanceOf(entries: readonly MonthEntry[], today: DateOnly): TimelineBalance {
  const balance: TimelineBalance = { billed: 0, paid: 0, outstanding: 0, overpaid: 0, lateMonths: 0 };
  for (const e of entries) {
    balance.paid += e.amountPaid;
    balance.overpaid += e.overpaid;
    if (!isLate(e, today)) continue;
    balance.outstanding += e.owed;
    balance.lateMonths++;
  }
  balance.billed = balance.paid + balance.outstanding - balance.overpaid;
  return balance;
}

/**
 * What the months with no payment record come to, between two months
 * (inclusive). "Expected" is this plus the records themselves: every student's
 * fee counts whether or not anybody has recorded it (the owner's decision of
 * 2026-12-19), and a recorded month counts once, as its record.
 */
export function unrecordedFees(entries: readonly MonthEntry[], span: { from?: MonthKey; to: MonthKey }): number {
  let sum = 0;
  for (const e of entries) {
    if (e.paymentId !== null || e.monthKey > span.to || (span.from && e.monthKey < span.from)) continue;
    sum += e.amount;
  }
  return sum;
}
