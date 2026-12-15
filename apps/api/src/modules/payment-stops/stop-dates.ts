import { CENTRE_DUE_DAY, type DateOnly } from '@edu/contracts';
import { addMonths, monthKeyOf } from '@edu/core';

const two = (n: number): string => String(n).padStart(2, '0');

/**
 * The first day a centre can stop anyone, counted from the day the feature
 * reaches it or is turned on again: the day after the next 5th, a 5th that is
 * today not counting. 3 January gives 6 January, 5 January gives 6 February.
 * So a centre always has a whole "pay by the 5th" ahead of it to enter the
 * payments it has received.
 */
export function firstStopDate(today: DateOnly): DateOnly {
  const month = monthKeyOf(today);
  const ahead = Number(today.slice(8, 10)) < CENTRE_DUE_DAY ? month : addMonths(month, 1);
  return `${ahead}-${two(CENTRE_DUE_DAY + 1)}`;
}

/** The next day after today on which a month's fee becomes late, not before the centre's first stop day. */
export function nextStopDate(today: DateOnly, from: DateOnly): DateOnly {
  const month = monthKeyOf(today);
  const ahead = Number(today.slice(8, 10)) <= CENTRE_DUE_DAY ? month : addMonths(month, 1);
  const next = `${ahead}-${two(CENTRE_DUE_DAY + 1)}`;
  return next < from ? from : next;
}

/** Whether one stopped stretch covers a day. The day they came back on is free from its first hour. */
export function covers(period: { stoppedOn: DateOnly; resumedOn: DateOnly | null }, date: DateOnly): boolean {
  return period.stoppedOn <= date && (period.resumedOn === null || period.resumedOn > date);
}
