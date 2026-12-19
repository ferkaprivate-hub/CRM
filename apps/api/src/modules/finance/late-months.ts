import type { DateOnly, MonthEntry, MonthKey } from '@edu/contracts';
import { isLate } from '@edu/finance';

export interface LateMonth {
  monthKey: MonthKey;
  owed: number;
  dueDate: DateOnly | null;
}

/**
 * The months of one enrolment that are late: something is still owed and the
 * due date has passed (the owner's rules of 2026-11-27, see
 * `PaymentTimelineService`).
 *
 * The rule is `isLate` in `@edu/finance`, and the only one: Debtors, its
 * warnings, the lists the Telegram bots post, the stopping of students who have
 * not paid and the Outstanding on a student's page all ask it, so nobody is
 * stopped who is not on the Debtors page, or the other way round.
 */
export function lateMonths(entries: readonly MonthEntry[], today: DateOnly): LateMonth[] {
  return entries
    .filter((e) => isLate(e, today))
    .map((e) => ({ monthKey: e.monthKey, owed: e.owed, dueDate: e.dueDate }));
}
