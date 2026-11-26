/**
 * Month arithmetic on `YYYY-MM` keys.
 *
 * Every function here is pure string/integer math — no `Date` objects. That is
 * deliberate: the browser runs in the user's zone and the API runs in UTC, so
 * any calculation that round-trips through `Date` can land on a different
 * calendar day depending on where it executes. Keys are compared and advanced
 * numerically instead, which makes the result identical everywhere.
 */

/** A `YYYY-MM` month key. */
export type MonthKey = string;

/** A `YYYY-MM-DD` calendar date, as Postgres `date` hands it back. */
export type DateOnly = string;

const MONTH_KEY_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATE_ONLY_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export function isMonthKey(value: string): boolean {
  return MONTH_KEY_RE.test(value);
}

/**
 * A real calendar date in `YYYY-MM-DD` form. The day is checked against the
 * month's length, so `2026-02-30` is refused here rather than by Postgres,
 * where it used to surface as a 500.
 */
export function isDateOnly(value: string): boolean {
  if (!DATE_ONLY_RE.test(value)) return false;
  return Number(value.slice(8, 10)) <= daysInMonth(value.slice(0, 7));
}

function parseMonthKey(key: MonthKey): { year: number; month: number } {
  if (!isMonthKey(key)) {
    throw new RangeError(`Invalid month key: ${JSON.stringify(key)} (expected YYYY-MM)`);
  }
  return { year: Number(key.slice(0, 4)), month: Number(key.slice(5, 7)) };
}

function toMonthKey(year: number, month: number): MonthKey {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

/** The `YYYY-MM` prefix of a `YYYY-MM-DD` date. */
export function monthKeyOf(date: DateOnly): MonthKey {
  return date.slice(0, 7);
}

/** Shift a month key by `delta` months (negative shifts backwards). */
export function addMonths(key: MonthKey, delta: number): MonthKey {
  const { year, month } = parseMonthKey(key);
  // Work in absolute months so negative deltas wrap correctly: JS `%` keeps the
  // sign of the dividend, so `Math.floor` division is what makes this safe.
  const total = year * 12 + (month - 1) + delta;
  return toMonthKey(Math.floor(total / 12), (total % 12) + 1);
}

/** `a - b` in whole months. Positive when `a` is later than `b`. */
export function diffMonths(a: MonthKey, b: MonthKey): number {
  const x = parseMonthKey(a);
  const y = parseMonthKey(b);
  return (x.year - y.year) * 12 + (x.month - y.month);
}

/** Inclusive list of month keys from `start` to `end`; empty if `start > end`. */
export function monthRange(start: MonthKey, end: MonthKey, max = 120): MonthKey[] {
  const span = diffMonths(end, start);
  if (span < 0) return [];
  const out: MonthKey[] = [];
  for (let i = 0; i <= span && out.length < max; i++) {
    out.push(addMonths(start, i));
  }
  return out;
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** Number of days in the given month. */
export function daysInMonth(key: MonthKey): number {
  const { year, month } = parseMonthKey(key);
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

/** First calendar day of the month, as `YYYY-MM-DD`. */
export function firstDayOfMonth(key: MonthKey): DateOnly {
  return `${key}-01`;
}

/** Last calendar day of the month, as `YYYY-MM-DD`. */
export function lastDayOfMonth(key: MonthKey): DateOnly {
  return `${key}-${String(daysInMonth(key)).padStart(2, '0')}`;
}

/**
 * ISO weekday of a calendar date: 1 = Monday … 7 = Sunday.
 *
 * Sakamoto's method, on the date's own digits: no `Date`, so no time zone can
 * move it to the day before.
 */
export function isoWeekday(date: DateOnly): number {
  const offsets = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4];
  let year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  if (month < 3) year -= 1;
  const sunday0 =
    (year + Math.floor(year / 4) - Math.floor(year / 100) + Math.floor(year / 400) + offsets[month - 1] + day) % 7;
  return sunday0 === 0 ? 7 : sunday0;
}

/** Every date of a month that falls on one of the given ISO weekdays, in order. */
export function datesOnWeekdays(key: MonthKey, weekdays: readonly number[]): DateOnly[] {
  const wanted = new Set(weekdays);
  const out: DateOnly[] = [];
  const days = daysInMonth(key);
  for (let d = 1; d <= days; d++) {
    const date = `${key}-${String(d).padStart(2, '0')}`;
    if (wanted.has(isoWeekday(date))) out.push(date);
  }
  return out;
}

/**
 * The current month key in a named IANA time zone.
 *
 * The zone is passed in rather than read from the environment so the server
 * (UTC) and the browser agree on which month "now" falls in. Around midnight on
 * the 1st they otherwise disagree, which silently shifts every unpaid month.
 */
export function currentMonthKey(timeZone: string, now: Date = new Date()): MonthKey {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now);
  const year = parts.find((p) => p.type === 'year')?.value ?? '0000';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  return `${year}-${month}`;
}

/** Today's calendar date in a named IANA time zone, as `YYYY-MM-DD`. */
export function currentDate(timeZone: string, now: Date = new Date()): DateOnly {
  // 'en-CA' formats as YYYY-MM-DD, which is exactly the shape we want.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/**
 * The wall-clock time in a named IANA time zone, as `HH:MM`.
 *
 * Whether a lesson is happening *now* is decided by the organization's clock,
 * not the viewer's: a server in UTC and a browser set to another country would
 * otherwise disagree about which lesson is live, and the camera button would
 * appear at the wrong hour.
 */
export function currentTime(timeZone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now);
}

/**
 * The ISO weekday in a named IANA time zone: 1 = Monday … 7 = Sunday.
 *
 * `Date.getUTCDay()` cannot answer this — at 02:00 Tashkent on a Monday it is
 * still Sunday in UTC, so every Monday-morning lesson would be looked up under
 * the wrong day.
 */
export function currentWeekday(timeZone: string, now: Date = new Date()): number {
  const day = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short' }).format(now);
  const order = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return order.indexOf(day) + 1;
}
