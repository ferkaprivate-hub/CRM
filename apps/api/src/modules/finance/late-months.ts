import type { DateOnly, MonthEntry, MonthKey } from '@edu/contracts';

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
 * The one place this is decided. The Debtors warnings, the lists the Telegram
 * bots post and the stopping of students who have not paid all ask it, so
 * nobody is stopped who is not on the Debtors page, or the other way round.
 */
export function lateMonths(entries: readonly MonthEntry[], today: DateOnly): LateMonth[] {
  return entries
    .filter((e) => e.owed > 0 && e.status !== 'upcoming' && e.dueDate !== null && e.dueDate < today)
    .map((e) => ({ monthKey: e.monthKey, owed: e.owed, dueDate: e.dueDate }));
}
