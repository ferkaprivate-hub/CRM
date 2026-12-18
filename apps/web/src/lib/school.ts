import type {
  AttendanceStatus,
  GradingPeriodDto,
  LessonTypeRef,
  OverallResult,
  Weekday,
} from '@edu/contracts';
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

/**
 * The name of a lesson type. The six the system creates carry a code and are
 * translated; a type the school added itself is data and shows as typed.
 */
export function lessonTypeLabel(t: Dictionary, ref: Partial<LessonTypeRef> | null | undefined): string {
  if (!ref?.lessonTypeId) return '';
  if (ref.lessonTypeCode) return t.school.lessonTypes[ref.lessonTypeCode];
  return ref.lessonTypeName ?? '';
}

/** Colour for a mark on the 1–5 scale: 5 emerald, 4 sky, 3 amber, 1–2 rose. */
export function gradeTone(value: number | null | undefined): string {
  if (value === 5) return 'bg-emerald-50 text-emerald-700 ring-emerald-600/20';
  if (value === 4) return 'bg-sky-50 text-sky-700 ring-sky-600/20';
  if (value === 3) return 'bg-amber-50 text-amber-700 ring-amber-600/20';
  if (value === 2 || value === 1) return 'bg-rose-50 text-rose-700 ring-rose-600/20';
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

/** The marks a school can give, highest first (how journals are laid out). */
export const GRADE_VALUES = [5, 4, 3, 2, 1] as const;

/**
 * Attendance colours. Present and late are both "the student was here", so
 * late is amber rather than red; an excused absence is separated from an
 * unexcused one because every report counts them apart.
 */
export function attendanceTone(status: AttendanceStatus | null | undefined): string {
  if (status === 'present') return 'bg-emerald-50 text-emerald-700 ring-emerald-600/20';
  if (status === 'late') return 'bg-amber-50 text-amber-700 ring-amber-600/20';
  if (status === 'excused') return 'bg-sky-50 text-sky-700 ring-sky-600/20';
  if (status === 'absent') return 'bg-rose-50 text-rose-700 ring-rose-600/20';
  return 'bg-slate-100 text-slate-500 ring-slate-500/20';
}

export const ATTENDANCE_VALUES = ['present', 'absent', 'late', 'excused'] as const;

export const missed = (status: AttendanceStatus | null): boolean => status === 'absent' || status === 'excused';

/** Kelmadi is still paid for, Sababli is not, until somebody says otherwise. */
export const defaultCharge = (status: AttendanceStatus): boolean | null => (missed(status) ? status === 'absent' : null);

export const attendanceLabel = (t: Dictionary, status: AttendanceStatus): string =>
  t.school.attendance.statuses[status];

/** One letter for the register grid, where a whole class fits on a screen. */
export const attendanceInitial = (t: Dictionary, status: AttendanceStatus): string =>
  t.school.attendance.initials[status];

/** `YYYY-MM-DD` for today in the browser's own zone, without any UTC rollover. */
export function todayIso(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

/** Calendar arithmetic on date strings, at UTC midnight so nothing shifts. */
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** The Monday-to-Sunday week a date falls in. */
export function weekOf(date: string): { from: string; to: string } {
  const day = new Date(Date.parse(`${date}T00:00:00Z`)).getUTCDay();
  const from = addDays(date, -((day === 0 ? 7 : day) - 1));
  return { from, to: addDays(from, 6) };
}
