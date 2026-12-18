import type { CourseSessionDto, ScheduleConflictDto, ScheduleDto, StudentLessonDto, StudentLessonsDto } from '@edu/contracts';
import type { Dictionary } from '@/i18n/en';
import { formatDayMonth } from '@/lib/format';
import { scheduleSummary } from '@/lib/sessions';

/**
 * The strong shades, which read on both themes. A schedule's `color` is an index
 * chosen when it is created, so it keeps its colour through a change.
 */
const DOTS = [
  'bg-sky-500',
  'bg-violet-500',
  'bg-amber-500',
  'bg-emerald-500',
  'bg-rose-500',
  'bg-teal-500',
  'bg-indigo-500',
  'bg-orange-500',
];

export const dotClass = (color: number): string => DOTS[color % DOTS.length];

/**
 * The colour each group is drawn in on a student's page. A schedule's own colour
 * is chosen within its group, so two groups usually share the first one; here the
 * groups take turns in name order instead, the shades hardest to mix up first: a
 * group is told by a small dot.
 */
const GROUP_SHADES = [0, 1, 7, 5, 6, 2, 3, 4];

export function groupColours(groups: StudentLessonsDto['groups']): Map<string, number> {
  return new Map(groups.map((group, i) => [group.courseId, GROUP_SHADES[i % GROUP_SHADES.length]]));
}

/** A missed lesson, which in a Kunlik group is paid for or not. */
export const isMissed = (lesson: StudentLessonDto): boolean => lesson.status === 'absent' || lesson.status === 'excused';

/** A lesson's identity, which survives a move: its session and the date the plan put it on. */
export const lessonKey = (lesson: Pick<StudentLessonDto, 'sessionId' | 'originalDate'>): string =>
  `${lesson.sessionId}|${lesson.originalDate}`;

/** `Dus, Cho, Jum 15:00–16:30`, however many different hours it takes. */
export const scheduleTitle = (t: Dictionary, slots: CourseSessionDto[]): string =>
  scheduleSummary(t, slots).join(' · ');

export const roomsOf = (slots: CourseSessionDto[]): string =>
  [...new Set(slots.flatMap((s) => (s.roomName ? [s.roomName] : [])))].join(', ');

/** `Aziza Karimova · 101-xona`, leaving out whatever a schedule does not have. */
export const scheduleSubtitle = (schedule: ScheduleDto): string =>
  [schedule.teacherName, roomsOf(schedule.slots)].filter(Boolean).join(' · ');

export const dateRange = (t: Dictionary, schedule: Pick<ScheduleDto, 'startDate' | 'endDate'>): string =>
  `${formatDayMonth(schedule.startDate)} — ${schedule.endDate ? formatDayMonth(schedule.endDate) : t.schedules.noEnd}`;

/** ISO weekday of a `YYYY-MM-DD`, worked out at UTC so no zone can shift the day. */
export function weekdayOf(date: string): number {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

function mondayOf(date: string): string {
  const ms = Date.parse(`${date}T00:00:00Z`) - (weekdayOf(date) - 1) * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

export interface CalendarRow<T> {
  key: string;
  /** One entry per column; null where this week has no lesson on that weekday. */
  cells: ({ date: string; items: T[] } | null)[];
}

/**
 * A month as a table of lesson days: a column only for weekdays that have
 * something on them, and a row per week that has anything at all. A lesson moved
 * to a new weekday brings that column in, for that month only.
 */
export function buildCalendar<T extends { date: string }>(items: T[]): { columns: number[]; rows: CalendarRow<T>[] } {
  const columns = [...new Set(items.map((i) => weekdayOf(i.date)))].sort((a, b) => a - b);
  const weeks = [...new Set(items.map((i) => mondayOf(i.date)))].sort();

  const rows = weeks.map((week) => ({
    key: week,
    cells: columns.map((day) => {
      const here = items.filter((i) => mondayOf(i.date) === week && weekdayOf(i.date) === day);
      return here.length ? { date: here[0].date, items: here } : null;
    }),
  }));
  return { columns, rows };
}

/** A clash as a sentence, in the language on screen. */
export function clashText(t: Dictionary, conflict: ScheduleConflictDto): string {
  const date = formatDayMonth(conflict.date);
  const other = conflict.otherName ?? '';
  switch (conflict.kind) {
    case 'teacher':
      return t.schedules.clash.teacher(date, conflict.startTime, conflict.teacherName ?? '', other);
    case 'room':
      return t.schedules.clash.room(date, conflict.startTime, conflict.roomName ?? '', other);
    default:
      return t.schedules.clash.group(date, conflict.startTime);
  }
}
