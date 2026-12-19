import type {
  AttendanceCountsDto,
  DateOnly,
  MonthKey,
  SalaryAdjustmentKind,
  SalaryStatus,
  SalaryType,
} from '@edu/contracts';
import { daysInMonth, firstDayOfMonth, lastDayOfMonth, monthKeyOf } from '@edu/core';

/**
 * The teacher salary engine.
 *
 * Pure, like the billing engine: no clock, no I/O, no locale. "Now" arrives as
 * `today`. The API only loads rows and calls these functions, so every rule
 * about what a month is worth lives here and is tested here.
 *
 * The owner's rules (2026-12-08):
 * - per lesson: the amount for each lesson **with attendance saved**, paid to
 *   the teacher on the lesson row (a substitute gets the lesson);
 * - per student: the amount for each student who came — marked *came* or
 *   *late*; absent students, excused or not, count nothing;
 * - monthly: the amount pro-rated by calendar days in a month the teacher
 *   starts or leaves partway through (starting on the 16th of a 30-day month
 *   earns 15/30). Lessons do not matter;
 * - terms are dated by month and never rewrite an earlier month; the count of
 *   lessons and students follows the register, so a correction flows through;
 * - a running month shows lesson pay "so far" and a monthly salary for the
 *   whole month, which can be paid up to it (the owner's answer to Q2);
 * - pay below what was paid shows as overpaid, settled by hand (Q3).
 *
 * And for KPI and penalties (2026-12-12), both given by hand:
 * - the month's pay is salary + KPI − penalties, and penalties can't take it
 *   below 0; what they could not take is not carried into another month;
 * - a cancelled one no longer counts;
 * - a teacher with no tariff is paid KPI − penalties.
 */

/** A teacher's tariff from a month on; null takes them off any tariff. */
export interface SalaryTermRow {
  fromMonth: MonthKey;
  tariffId: string | null;
}

export interface SalaryTariffRow {
  id: string;
  type: SalaryType;
  name: string;
  rates: readonly { fromMonth: MonthKey; amount: number }[];
}

/** What a month is paid by. */
export interface SalaryTerms {
  type: SalaryType;
  tariffId: string;
  tariffName: string;
  rate: number;
}

export interface WorkPeriod {
  startedOn: DateOnly;
  endedOn: DateOnly | null;
}

/** One lesson the teacher is on (the lesson row's teacher). */
export interface SalaryLessonInput {
  date: DateOnly;
  attendanceSaved: boolean;
  counts: Pick<AttendanceCountsDto, 'present' | 'late'> | null;
}

/** A KPI or a penalty given for the month. */
export interface SalaryAdjustmentInput {
  kind: SalaryAdjustmentKind;
  /** Always above 0: the kind says which way it goes. */
  amount: number;
  cancelled: boolean;
}

export interface SalaryMonthInput<L extends SalaryLessonInput> {
  month: MonthKey;
  terms: SalaryTerms | null;
  lessons: readonly L[];
  periods: readonly WorkPeriod[];
  /** The month's KPI and penalties, cancelled ones included. */
  adjustments?: readonly SalaryAdjustmentInput[];
  /** The sum of payouts that are not cancelled. */
  paid: number;
}

export interface SalaryMonthResult<L extends SalaryLessonInput> {
  /** The month is today's month. */
  running: boolean;
  /** Lessons that count, each with what it earns; empty for the monthly type. */
  counted: (L & { came: number; amount: number })[];
  lessonCount: number;
  studentCount: number;
  daysWorked: number | null;
  daysInMonth: number | null;
  /** What the tariff earned. Null when the month has no tariff. */
  salary: number | null;
  /** Not cancelled, both positive or 0. */
  kpi: number;
  penalties: number;
  /** Salary + KPI − penalties, never below 0. Null when there is nothing to work it out from. */
  total: number | null;
  paid: number;
  owed: number;
  overpaid: number;
  status: SalaryStatus;
}

/** The latest row whose month has started by `month`. */
function inForce<T extends { fromMonth: MonthKey }>(rows: readonly T[], month: MonthKey): T | null {
  let found: T | null = null;
  for (const row of rows) {
    if (row.fromMonth <= month && (found === null || row.fromMonth > found.fromMonth)) found = row;
  }
  return found;
}

/**
 * The terms a month is paid by: the teacher's latest tariff row from that month
 * or before, at that tariff's latest amount from that month or before. Null
 * when the teacher had no tariff then.
 */
export function salaryTermsFor(
  month: MonthKey,
  terms: readonly SalaryTermRow[],
  tariffs: ReadonlyMap<string, SalaryTariffRow>,
): SalaryTerms | null {
  const term = inForce(terms, month);
  if (!term || term.tariffId === null) return null;
  const tariff = tariffs.get(term.tariffId);
  if (!tariff) return null;
  const rate = inForce(tariff.rates, month);
  if (!rate) return null;
  return { type: tariff.type, tariffId: tariff.id, tariffName: tariff.name, rate: rate.amount };
}

/** Calendar days of the month inside any work period, both ends included. */
export function daysWorkedIn(month: MonthKey, periods: readonly WorkPeriod[]): number {
  const first = firstDayOfMonth(month);
  const last = lastDayOfMonth(month);
  const worked = new Set<number>();
  for (const period of periods) {
    const from = period.startedOn > first ? period.startedOn : first;
    const to = period.endedOn !== null && period.endedOn < last ? period.endedOn : last;
    if (from > to) continue;
    for (let day = Number(from.slice(8, 10)); day <= Number(to.slice(8, 10)); day++) worked.add(day);
  }
  return worked.size;
}

/** Students who came to a lesson: marked came or late. */
export const cameTo = (counts: SalaryLessonInput['counts']): number => (counts ? counts.present + counts.late : 0);

/** Worked out from the amounts, never sent. */
export function salaryStatus(total: number | null, paid: number): SalaryStatus {
  if (total === null) return 'noTariff';
  if (paid > total) return 'overpaid';
  if (total === 0 && paid === 0) return 'none';
  if (paid === 0) return 'unpaid';
  if (paid < total) return 'partial';
  return 'paid';
}

/**
 * The month's pay from its parts.
 *
 * With no tariff and no KPI or penalty there is nothing to work out, so it is
 * null ("No tariff set"), as it always was. One that was cancelled counts for
 * nothing, so it does not change that, unless the month was paid meanwhile: a
 * KPI paid out and then cancelled leaves money handed over for a month now
 * worth 0, which has to show as overpaid rather than disappear.
 */
export function salaryTotal(
  salary: number | null,
  kpi: number,
  penalties: number,
  cancelledButPaid = false,
): number | null {
  if (kpi === 0 && penalties === 0) return salary ?? (cancelledButPaid ? 0 : null);
  return Math.max(0, Math.round(((salary ?? 0) + kpi - penalties) * 100) / 100);
}

export function salaryForMonth<L extends SalaryLessonInput>(
  input: SalaryMonthInput<L>,
  options: { today: DateOnly },
): SalaryMonthResult<L> {
  const { month, terms, paid } = input;
  const running = monthKeyOf(options.today) === month;

  const counted: (L & { came: number; amount: number })[] = [];
  let daysWorked: number | null = null;
  let monthDays: number | null = null;
  let salary: number | null = null;

  if (terms) {
    if (terms.type === 'monthly') {
      monthDays = daysInMonth(month);
      daysWorked = daysWorkedIn(month, input.periods);
      salary = Math.round((terms.rate * daysWorked) / monthDays);
    } else {
      for (const lesson of input.lessons) {
        if (!lesson.attendanceSaved || monthKeyOf(lesson.date) !== month) continue;
        const came = cameTo(lesson.counts);
        const amount = terms.type === 'per_lesson' ? terms.rate : terms.rate * came;
        counted.push({ ...lesson, came, amount });
      }
      counted.sort((a, b) => a.date.localeCompare(b.date));
      salary = counted.reduce((sum, lesson) => sum + lesson.amount, 0);
    }
  }

  const adjustments = input.adjustments ?? [];
  const sumOf = (kind: SalaryAdjustmentKind): number =>
    adjustments.reduce((sum, a) => (a.kind === kind && !a.cancelled ? sum + a.amount : sum), 0);
  const kpi = sumOf('kpi');
  const penalties = sumOf('penalty');
  const total = salaryTotal(salary, kpi, penalties, adjustments.length > 0 && paid > 0);

  return {
    running,
    counted,
    lessonCount: counted.length,
    studentCount: counted.reduce((sum, lesson) => sum + lesson.came, 0),
    daysWorked,
    daysInMonth: monthDays,
    salary,
    kpi,
    penalties,
    total,
    paid,
    owed: total === null ? 0 : Math.max(0, total - paid),
    overpaid: total === null ? 0 : Math.max(0, paid - total),
    status: salaryStatus(total, paid),
  };
}
