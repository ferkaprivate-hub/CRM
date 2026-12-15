import { addMonths, currentDate, monthKeyOf } from '@edu/core';
import type { PaymentStopDto } from '@edu/contracts';
import type { Dictionary } from '@/i18n';
import { formatCurrency, formatDayMonth, formatMonthNames } from '@/lib/format';

/** What is said about a stop, the same on the group's page, the student's, and a task. */
export type StopFacts = Pick<PaymentStopDto, 'state' | 'since' | 'extraUntil' | 'extraByName' | 'owed' | 'months'>;

/** A student in a group who is stopped or on extra time: whom the two dialogs are about. */
export interface StoppedStudent extends StopFacts {
  enrollmentId: string;
  studentName: string;
  courseName: string;
}

/** The facts an enrolment's stop gives the dialogs. */
export const stoppedStudent = (
  enrollment: { id: string; studentName?: string | null; courseName?: string | null },
  stop: PaymentStopDto,
): StoppedStudent => ({
  ...stop,
  enrollmentId: enrollment.id,
  studentName: enrollment.studentName ?? '',
  courseName: enrollment.courseName ?? '',
});

/** "Stopped", or "Extra time until 15 January". */
export const stopLabel = (t: Dictionary, stop: StopFacts): string =>
  stop.state === 'extraTime' && stop.extraUntil
    ? t.paymentStops.extraTime(formatDayMonth(stop.extraUntil))
    : t.paymentStops.stopped;

/** "Owes 400 000 so'm for January"; null for someone the server sent no sum to. */
export const owesLine = (t: Dictionary, stop: StopFacts): string | null =>
  stop.owed && stop.months?.length
    ? t.paymentStops.owes(formatCurrency(stop.owed), formatMonthNames(stop.months, stop.since.slice(0, 4)))
    : null;

/** Since when, or on extra time who gave it. */
export function stopDetail(t: Dictionary, stop: StopFacts): string | null {
  if (stop.state === 'stopped') return t.paymentStops.since(formatDayMonth(stop.since));
  return stop.extraByName ? t.paymentStops.givenBy(stop.extraByName) : null;
}

/** The day of the month a course centre's fee falls due. */
const DUE_DAY = '05';

/**
 * What happens after "Continue studies": every month late now is forgiven the
 * stop, so the next fee that can stop them is the first one after those that
 * is not due yet. Without the months (nobody sent them) it says so in general.
 */
export function nextFeeLine(t: Dictionary, stop: StopFacts): string {
  const newest = stop.months?.[stop.months.length - 1];
  if (!newest) return t.paymentStops.nextFeeNoMonth;
  const today = currentDate('Asia/Tashkent');
  let month = addMonths(newest, 1);
  if (`${month}-${DUE_DAY}` < today) {
    month = monthKeyOf(today);
    if (`${month}-${DUE_DAY}` < today) month = addMonths(month, 1);
  }
  return t.paymentStops.nextFee(formatMonthNames([month], month.slice(0, 4)), formatDayMonth(`${month}-${DUE_DAY}`));
}
