import type { DateOnly, ScheduleStatus } from '@edu/contracts';
import { addDays, isoWeekday } from '../school/school.dates';

/**
 * How lesson dates are worked out from a schedule. Pure: "today" is always
 * passed in, and everything is string arithmetic on `YYYY-MM-DD`.
 */

/**
 * How far ahead an open-ended schedule is worked out. A weekly pattern repeats,
 * so anything that clashes at all clashes well inside this; what it bounds is
 * how much a request can ask for.
 */
export const OPEN_ENDED_DAYS = 400;

export interface Dated {
  startDate: DateOnly | null;
  endDate: DateOnly | null;
}

export interface DateRange {
  from: DateOnly;
  /** Null runs on with no end. */
  to: DateOnly | null;
}

export const hhmm = (time: string): string => time.slice(0, 5);

export function earliest(a: DateOnly | null, b: DateOnly | null): DateOnly | null {
  if (a === null) return b;
  if (b === null) return a;
  return a < b ? a : b;
}

/**
 * The dates a schedule can really have lessons on: its own, cut down to the
 * group's. Shortening a group therefore shortens its calendar with nothing
 * else to update, and the card and the calendar cannot disagree.
 */
export function effectiveRange(schedule: { startDate: DateOnly; endDate: DateOnly | null }, course: Dated): DateRange {
  return {
    from: course.startDate && course.startDate > schedule.startDate ? course.startDate : schedule.startDate,
    to: earliest(schedule.endDate, course.endDate),
  };
}

export function scheduleStatus(
  schedule: { startDate: DateOnly; endDate: DateOnly | null },
  course: Dated,
  today: DateOnly,
): ScheduleStatus {
  if (today < schedule.startDate) return 'upcoming';
  const { to } = effectiveRange(schedule, course);
  return to !== null && to < today ? 'ended' : 'running';
}

/** Every date a weekly slot falls on inside a range, in order. */
export function slotDates(dayOfWeek: number, from: DateOnly, to: DateOnly): DateOnly[] {
  if (to < from) return [];
  const dates: DateOnly[] = [];
  const first = addDays(from, (dayOfWeek - isoWeekday(from) + 7) % 7);
  for (let date = first; date <= to; date = addDays(date, 7)) dates.push(date);
  return dates;
}

/** Touching ends do not overlap: 15:00–16:30 and 16:30–18:00 are back to back. */
export function timesOverlap(
  a: { startTime: string; endTime: string },
  b: { startTime: string; endTime: string },
): boolean {
  return a.startTime < b.endTime && b.startTime < a.endTime;
}

/** `2026-11-28` → `28.11.2026`, the same in all three languages of a message. */
export function dottedDate(date: DateOnly): string {
  const [year, month, day] = date.split('-');
  return `${day}.${month}.${year}`;
}
