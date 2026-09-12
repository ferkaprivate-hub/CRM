import type { GradingPeriodDto, OverallResult, Weekday } from '@edu/contracts';
import type { Dictionary } from '@/i18n';

/** `1` → `ST-000001`. The number is per school and never reused. */
export const studentNumber = (n: number): string => `ST-${String(n).padStart(6, '0')}`;

/** `Q1` → “Quarter 1” / “1-chorak” / “1 четверть”; anything else as stored. */
export function periodLabel(t: Dictionary, period: Pick<GradingPeriodDto, 'name'>): string {
  return (t.school.periods as Record<string, string>)[period.name] ?? period.name;
}

export function weekdayLabel(t: Dictionary, day: Weekday | number): string {
  return (t.school.weekdays as Record<number, string>)[day] ?? String(day);
}

export function overallLabel(t: Dictionary, overall: OverallResult): string {
  return t.school.overall[overall];
}

/** Colour for a mark on the 2–5 scale: 5 emerald, 4 sky, 3 amber, 2 rose. */
export function gradeTone(value: number | null | undefined): string {
  if (value === 5) return 'bg-emerald-50 text-emerald-700 ring-emerald-600/20';
  if (value === 4) return 'bg-sky-50 text-sky-700 ring-sky-600/20';
  if (value === 3) return 'bg-amber-50 text-amber-700 ring-amber-600/20';
  if (value === 2) return 'bg-rose-50 text-rose-700 ring-rose-600/20';
  return 'bg-slate-100 text-slate-500 ring-slate-500/20';
}

export const overallTone = (overall: OverallResult): string =>
  overall === 'excellent'
    ? 'text-emerald-600'
    : overall === 'good'
      ? 'text-sky-600'
      : overall === 'satisfactory'
        ? 'text-amber-600'
        : overall === 'unsatisfactory'
          ? 'text-rose-600'
          : 'text-slate-500';

/** The 2–5 marks a school can give, highest first (how journals are laid out). */
export const GRADE_VALUES = [5, 4, 3, 2] as const;
