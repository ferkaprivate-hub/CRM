import { useMemo, useState } from 'react';
import { daysInMonth, firstDayOfMonth, isoWeekday, monthKeyOf } from '@edu/core';
import type { DateOnly, StudentLessonDto, StudentLessonsDto } from '@edu/contracts';
import { Modal } from '@/components/ui';
import { useI18n } from '@/i18n';
import { formatDayMonth, formatDayMonthShort } from '@/lib/format';
import { dotClass, isMissed, lessonKey } from '@/lib/schedule';
import { addDays, attendanceInitial, attendanceLabel, attendanceTone, weekdayLabel } from '@/lib/school';
import { shortDay } from '@/lib/sessions';
import { ChargeToggle } from './ChargeToggle';

type StudentGroup = StudentLessonsDto['groups'][number];

/** One of the student's lessons, with the group it belongs to. */
interface Placed {
  group: StudentGroup;
  colour: number;
  lesson: StudentLessonDto;
}

type Mark = 'present' | 'late' | 'absent' | 'excused' | 'notMarked' | 'upcoming';

/** Today's lesson without a register counts as not marked, as in the list. */
const markOf = (lesson: StudentLessonDto, today: DateOnly): Mark =>
  lesson.status ?? (lesson.date > today ? 'upcoming' : 'notMarked');

const UPCOMING_TONE = 'bg-white text-slate-500 ring-slate-200';
const MOVED_IN_TONE = 'bg-violet-50 text-violet-700 ring-violet-600/20';
const MOVED_AWAY_TONE = 'bg-slate-100 text-slate-400 ring-slate-200';

const markTone = (mark: Mark): string =>
  mark === 'upcoming' ? UPCOMING_TONE : attendanceTone(mark === 'notMarked' ? null : mark);

const dayOf = (date: DateOnly): number => Number(date.slice(8));

/** Monday-first weeks of a month, with nulls before the 1st and after the last day. */
function monthWeeks(month: string): (DateOnly | null)[][] {
  const first = firstDayOfMonth(month);
  const cells: (DateOnly | null)[] = Array.from({ length: isoWeekday(first) - 1 }, () => null);
  for (let i = 0; i < daysInMonth(month); i++) cells.push(addDays(first, i));
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}

interface Props {
  data: StudentLessonsDto;
  colours: Map<string, number>;
  /** The lesson whose money side is being saved, by `lessonKey`. */
  busyKey: string | null;
  error: string | null;
  onCharge: (courseId: string, lesson: StudentLessonDto, charged: boolean) => void;
}

/**
 * A course centre student's month as a calendar: every day of the month, each
 * lesson in its group's colour with the student's mark, the way a group's own
 * calendar draws a moved lesson (crossed out where it was, an arrow where it went).
 * A day opens its lessons, where staff switch a missed one's money side as on the list.
 */
export function StudentLessonCalendar({ data, colours, busyKey, error, onCharge }: Props) {
  const { t } = useI18n();
  const [picked, setPicked] = useState<DateOnly | null>(null);

  const { onDay, movedAway, all } = useMemo(() => {
    const onDay = new Map<DateOnly, Placed[]>();
    const movedAway = new Map<DateOnly, Placed[]>();
    const all: Placed[] = [];
    const add = (map: Map<DateOnly, Placed[]>, date: DateOnly, item: Placed) => map.set(date, [...(map.get(date) ?? []), item]);
    for (const group of data.groups) {
      const colour = colours.get(group.courseId) ?? 0;
      for (const lesson of group.lessons) {
        const item = { group, colour, lesson };
        all.push(item);
        add(onDay, lesson.date, item);
        // The square it left, when that is in this month too.
        if (lesson.originalDate !== lesson.date && monthKeyOf(lesson.originalDate) === data.month) {
          add(movedAway, lesson.originalDate, item);
        }
      }
    }
    const byTime = (a: Placed, b: Placed) => a.lesson.startTime.localeCompare(b.lesson.startTime);
    onDay.forEach((list) => list.sort(byTime));
    return { onDay, movedAway, all };
  }, [data, colours]);

  const shown = data.groups.filter((g) => g.lessons.length > 0);
  const weeks = monthWeeks(data.month);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-5">
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1">
        {shown.map((group) => (
          <span key={group.courseId} className="flex min-w-0 items-center gap-1.5 text-sm font-medium text-slate-800">
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dotClass(colours.get(group.courseId) ?? 0)}`} />
            <span className="truncate">{group.courseName}</span>
          </span>
        ))}
      </div>

      <div className="space-y-1 sm:space-y-1.5">
        <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
          {[1, 2, 3, 4, 5, 6, 7].map((day) => (
            <p key={day} className="text-center text-[11px] text-slate-400 sm:text-xs">
              {shortDay(t, day)}
            </p>
          ))}
        </div>
        {weeks.map((week) => (
          <div key={week.find(Boolean)} className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {week.map((date, i) =>
              date ? (
                <DayCell
                  key={date}
                  date={date}
                  today={data.today}
                  lessons={onDay.get(date) ?? []}
                  ghosts={movedAway.get(date) ?? []}
                  onPick={() => setPicked(date)}
                />
              ) : (
                <div key={i} />
              ),
            )}
          </div>
        ))}
      </div>

      <div className="mt-4 space-y-2 border-t border-slate-100 pt-3">
        <MonthSummary lessons={all.map((p) => p.lesson)} today={data.today} />
        <Legend />
      </div>

      {picked && (
        <DayPanel
          date={picked}
          today={data.today}
          lessons={onDay.get(picked) ?? []}
          ghosts={movedAway.get(picked) ?? []}
          canCharge={data.canCharge}
          busyKey={busyKey}
          error={error}
          onCharge={onCharge}
          onPick={(date) => setPicked(monthKeyOf(date) === data.month ? date : null)}
          onClose={() => setPicked(null)}
        />
      )}
    </div>
  );
}

// ── A day square ────────────────────────────────────────────────────────────

/** One lesson inside a square: the group's dot and the mark, a letter on a phone and a word above. */
function Chip({ item, today, away = false }: { item: Placed; today: DateOnly; away?: boolean }) {
  const { t } = useI18n();
  const { lesson } = item;
  const mark = markOf(lesson, today);
  const movedIn = lesson.originalDate !== lesson.date;

  let tone = markTone(mark);
  let full: string;
  let short: string;
  if (away) {
    tone = MOVED_AWAY_TONE;
    full = `→ ${formatDayMonthShort(lesson.date)}`;
    short = `→${dayOf(lesson.date)}`;
  } else if (mark === 'upcoming' && movedIn) {
    tone = MOVED_IN_TONE;
    full = `← ${formatDayMonthShort(lesson.originalDate)}`;
    short = `←${dayOf(lesson.originalDate)}`;
  } else if (mark === 'upcoming') {
    full = lesson.startTime;
    short = '';
  } else if (mark === 'notMarked') {
    full = t.studentLessons.notMarked;
    short = '–';
  } else {
    full = attendanceLabel(t, mark);
    short = attendanceInitial(t, mark);
  }

  return (
    <span
      title={`${item.group.courseName} · ${lesson.startTime}–${lesson.endTime}`}
      className={`flex min-w-0 items-center gap-0.5 rounded px-0.5 py-0.5 text-[10px] font-semibold leading-none ring-1 ring-inset sm:gap-1 sm:px-1 sm:text-[11px] ${tone}`}
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full sm:h-2 sm:w-2 ${dotClass(item.colour)} ${away ? 'opacity-50' : ''}`} />
      <span className="truncate sm:hidden">{short}</span>
      <span className="hidden truncate sm:inline">{full}</span>
    </span>
  );
}

function DayCell({
  date,
  today,
  lessons,
  ghosts,
  onPick,
}: {
  date: DateOnly;
  today: DateOnly;
  lessons: Placed[];
  ghosts: Placed[];
  onPick: () => void;
}) {
  const isToday = date === today;
  const base =
    'flex min-h-[3.25rem] min-w-0 flex-col gap-0.5 rounded-lg border p-1 text-left sm:min-h-[4.25rem] sm:gap-1 sm:rounded-xl sm:p-1.5';
  const ring = isToday ? 'border-sky-500 bg-sky-50 ring-1 ring-sky-500' : '';

  // A day with nothing on it is plain, and nothing to open.
  if (lessons.length === 0 && ghosts.length === 0) {
    return (
      <div className={`${base} ${ring || 'border-transparent bg-slate-50'}`}>
        <span className={`text-xs leading-none sm:text-sm ${isToday ? 'font-semibold text-sky-700' : 'text-slate-400'}`}>{dayOf(date)}</span>
      </div>
    );
  }

  const number = lessons.length === 0 ? 'text-slate-400 line-through' : isToday ? 'text-sky-700' : 'text-slate-900';
  return (
    <button
      type="button"
      onClick={onPick}
      className={`${base} ${ring || (lessons.length === 0 ? 'border-slate-200 bg-slate-100' : 'border-slate-200 bg-white')} transition hover:shadow-sm`}
    >
      <span className={`text-xs font-semibold leading-none sm:text-sm ${number}`}>{dayOf(date)}</span>
      {lessons.map((item) => (
        <Chip key={lessonKey(item.lesson)} item={item} today={today} />
      ))}
      {ghosts.map((item) => (
        <Chip key={`away|${lessonKey(item.lesson)}`} item={item} today={today} away />
      ))}
    </button>
  );
}

// ── Under the calendar ──────────────────────────────────────────────────────

function MonthSummary({ lessons, today }: { lessons: StudentLessonDto[]; today: DateOnly }) {
  const { t } = useI18n();
  const count = (mark: Mark) => lessons.filter((l) => markOf(l, today) === mark).length;
  const present = count('present');
  const late = count('late');
  const absent = count('absent');
  const excused = count('excused');
  const notMarked = count('notMarked');
  const marked = present + late + absent + excused;
  const percent = marked > 0 ? Math.round(((present + late) / marked) * 100) : null;
  const dot = <span className="text-slate-300"> · </span>;
  const part = (label: string, n: number, tone: string) => (
    <>
      {dot}
      {label} <b className={tone}>{n}</b>
    </>
  );

  return (
    <p className="text-sm text-slate-600">
      <b className="text-slate-900">{lessons.length}</b> {t.schedules.lessonsWord(lessons.length)}
      {part(attendanceLabel(t, 'present'), present, 'text-emerald-600')}
      {part(attendanceLabel(t, 'late'), late, 'text-amber-600')}
      {part(attendanceLabel(t, 'absent'), absent, 'text-rose-600')}
      {part(attendanceLabel(t, 'excused'), excused, 'text-sky-600')}
      {notMarked > 0 && part(t.studentLessons.notMarked, notMarked, 'text-slate-900')}
      {percent !== null && (
        <>
          {dot}
          {t.schedules.attendanceWord} <b className="text-emerald-600">{percent}%</b>
        </>
      )}
    </p>
  );
}

function Legend() {
  const { t } = useI18n();
  const items = [
    ...(['present', 'late', 'absent', 'excused'] as const).map((status) => ({
      tone: attendanceTone(status),
      sign: attendanceInitial(t, status),
      label: attendanceLabel(t, status),
    })),
    { tone: markTone('notMarked'), sign: '–', label: t.studentLessons.notMarked },
    { tone: UPCOMING_TONE, sign: '', label: t.studentLessons.upcoming },
    { tone: MOVED_AWAY_TONE, sign: '→', label: t.schedules.legend.moved },
  ];
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1.5">
      {items.map((item) => (
        <span key={item.label} className="flex items-center gap-1.5 text-xs text-slate-500">
          <span
            className={`inline-flex h-4 min-w-[1rem] items-center justify-center rounded px-0.5 text-[10px] font-semibold leading-none ring-1 ring-inset ${item.tone}`}
          >
            {item.sign}
          </span>
          {item.label}
        </span>
      ))}
    </div>
  );
}

// ── A day, open ─────────────────────────────────────────────────────────────

function MarkBadge({ lesson, today }: { lesson: StudentLessonDto; today: DateOnly }) {
  const { t } = useI18n();
  if (lesson.status) {
    return (
      <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${attendanceTone(lesson.status)}`}>
        {attendanceLabel(t, lesson.status)}
      </span>
    );
  }
  return (
    <span className="shrink-0 text-xs text-slate-400">
      {lesson.date > today ? t.studentLessons.upcoming : t.studentLessons.notMarked}
    </span>
  );
}

function GroupName({ item, faded = false }: { item: Placed; faded?: boolean }) {
  const { t } = useI18n();
  return (
    <p className={`flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold ${faded ? 'text-slate-500' : 'text-slate-900'}`}>
      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dotClass(item.colour)} ${faded ? 'opacity-50' : ''}`} />
      <span className="min-w-0 break-words">{item.group.courseName}</span>
      {item.group.billingType === 'daily' && (
        <span className="shrink-0 rounded-full bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700">
          {t.groups.billingDaily}
        </span>
      )}
    </p>
  );
}

function DayPanel({
  date,
  today,
  lessons,
  ghosts,
  canCharge,
  busyKey,
  error,
  onCharge,
  onPick,
  onClose,
}: {
  date: DateOnly;
  today: DateOnly;
  lessons: Placed[];
  ghosts: Placed[];
  canCharge: boolean;
  busyKey: string | null;
  error: string | null;
  onCharge: Props['onCharge'];
  onPick: (date: DateOnly) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  return (
    <Modal open onClose={onClose} size="sm" title={`${weekdayLabel(t, isoWeekday(date))}, ${formatDayMonth(date)}`}>
      <div className="space-y-3">
        {error && <p className="text-sm text-rose-600">{error}</p>}

        {lessons.map((item) => {
          const { lesson, group } = item;
          return (
            <div key={lessonKey(lesson)} className="rounded-xl border border-slate-200 p-3">
              <div className="flex items-start justify-between gap-2">
                <GroupName item={item} />
                <MarkBadge lesson={lesson} today={today} />
              </div>
              <p className="mt-1 text-sm text-slate-500">
                {lesson.startTime}–{lesson.endTime}
                {lesson.originalDate !== lesson.date && (
                  <span className="text-violet-700"> · {t.studentLessons.movedFrom(formatDayMonth(lesson.originalDate))}</span>
                )}
              </p>
              {lesson.reason && <p className="mt-1 text-sm text-slate-600">{lesson.reason}</p>}
              {group.billingType === 'daily' && isMissed(lesson) && (
                <div className="mt-2">
                  <ChargeToggle
                    charged={lesson.charged ?? lesson.status === 'absent'}
                    editable={canCharge}
                    busy={busyKey === lessonKey(lesson)}
                    onChange={(charged) => onCharge(group.courseId, lesson, charged)}
                  />
                </div>
              )}
            </div>
          );
        })}

        {ghosts.map((item) => (
          <div key={`away|${lessonKey(item.lesson)}`} className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-3">
            <GroupName item={item} faded />
            <p className="mt-1 text-sm text-slate-500">
              <button type="button" onClick={() => onPick(item.lesson.date)} className="font-medium text-sky-700 hover:underline">
                {t.studentLessons.movedTo(formatDayMonth(item.lesson.date))}
              </button>
              <span>
                {' '}
                · {item.lesson.startTime}–{item.lesson.endTime}
              </span>
            </p>
          </div>
        ))}
      </div>
    </Modal>
  );
}
