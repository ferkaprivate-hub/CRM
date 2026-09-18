import type { Weekday } from '@edu/contracts';

/**
 * Calendar arithmetic on `YYYY-MM-DD` strings.
 *
 * Every function here builds its `Date` at UTC midnight and reads it back with
 * the UTC getters. A local-midnight `Date` rolls back a day east of UTC the
 * moment it is formatted — the same bug that once made every payment due date
 * one day early — and a school timetable is exactly the kind of place it would
 * hide: Monday's lessons quietly appearing under Sunday.
 */

const DAY_MS = 86_400_000;

const utc = (date: string): number => Date.parse(`${date}T00:00:00Z`);

const format = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** ISO weekday: 1 = Monday … 7 = Sunday, matching the timetable's `dayOfWeek`. */
export function isoWeekday(date: string): Weekday {
  const day = new Date(utc(date)).getUTCDay();
  return (day === 0 ? 7 : day) as Weekday;
}

export function addDays(date: string, days: number): string {
  return format(utc(date) + days * DAY_MS);
}

/** Whole days from `from` to `to`; negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((utc(to) - utc(from)) / DAY_MS);
}

/** Every date from `from` to `to` inclusive, in order. */
export function eachDate(from: string, to: string): string[] {
  const out: string[] = [];
  for (let ms = utc(from); ms <= utc(to); ms += DAY_MS) out.push(format(ms));
  return out;
}

/** The Monday-to-Sunday week `date` falls in. */
export function weekOf(date: string): { from: string; to: string } {
  const offset = isoWeekday(date) - 1;
  const from = addDays(date, -offset);
  return { from, to: addDays(from, 6) };
}
