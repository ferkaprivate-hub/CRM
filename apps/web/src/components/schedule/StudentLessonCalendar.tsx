import { useMemo, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { daysInMonth, firstDayOfMonth, isoWeekday, monthKeyOf } from '@edu/core';
import type { DateOnly, StudentLessonDto, StudentLessonsDto } from '@edu/contracts';
import { Modal } from '@/components/ui';
import { useI18n, type Dictionary } from '@/i18n';
import { formatDayMonth } from '@/lib/format';
import { dotClass, isMissed, lessonKey } from '@/lib/schedule';
import { addDays, attendanceInitial, attendanceLabel, attendanceTone, weekdayLabel } from '@/lib/school';
import { shortDay } from '@/lib/sessions';
import { StoppedPill } from '@/components/payment-stops/PaymentStopTag';
import { ChargeToggle } from './ChargeToggle';

type StudentGroup = StudentLessonsDto['groups'][number];

/** One of the student's lessons, with the group it belongs to. */
interface Placed {
  group: StudentGroup;
  colour: number;
  lesson: StudentLessonDto;
}

type Mark = 'present' | 'late' | 'absent' | 'excused' | 'stopped' | 'notMarked' | 'upcoming';

/**
 * Today's lesson without a register counts as not marked. One on a day the
 * student was stopped in the group for an unpaid fee is neither: nobody could
 * have marked it.
 */
const markOf = (lesson: StudentLessonDto, today: DateOnly): Mark =>
  lesson.status ?? (lesson.stopped ? 'stopped' : lesson.date > today ? 'upcoming' : 'notMarked');

/** As the "Stopped" tag beside the student. */
const STOPPED_TONE = 'bg-rose-50 text-rose-700 ring-rose-600/20';
const STOPPED_SIGN = '■';
const UPCOMING_TONE = 'bg-white text-slate-500 ring-slate-200';
const MOVED_IN_TONE = 'bg-violet-50 text-violet-700 ring-violet-600/20';
const MOVED_AWAY_TONE = 'bg-slate-100 text-slate-500 ring-slate-200';

const markTone = (mark: Mark): string =>
  mark === 'upcoming' ? UPCOMING_TONE : mark === 'stopped' ? STOPPED_TONE : attendanceTone(mark === 'notMarked' ? null : mark);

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
  /** The month to draw while there is nothing else to say which. */
  month: string;
  /** Nothing until the first month has come: its days stand there without lessons. */
  data: StudentLessonsDto | undefined;
  colours: Map<string, number>;
  /** The lesson whose money side is being saved, by `lessonKey`. */
  busyKey: string | null;
  error: string | null;
  onCharge: (courseId: string, lesson: StudentLessonDto, charged: boolean) => void;
  /** A day was opened or closed, so what went wrong in the last one is over. */
  onPickDay: () => void;
}

/**
 * A course centre student's month as a calendar: every day of the month on one
 * line, its number and the student's mark, the way a group's own calendar draws a
 * moved lesson (crossed out where it was, an arrow where it went). A day opens its
 * lessons, where staff switch a missed one's money side.
 *
 * Sizes follow the card's own width (`box-mid`, `box-wide`), since it is half the
 * page on a computer and all of it on a phone. The day window stays outside that
 * box: a browser may place a fixed window inside it instead of over the screen.
 */
export function StudentLessonCalendar({ month, data, colours, busyKey, error, onCharge, onPickDay }: Props) {
  const { t } = useI18n();
  const [picked, setPicked] = useState<DateOnly | null>(null);
  const shownMonth = data?.month ?? month;
  const today = data?.today ?? '';

  const { onDay, movedAway, lessons } = useMemo(() => {
    const onDay = new Map<DateOnly, Placed[]>();
    const movedAway = new Map<DateOnly, Placed[]>();
    const lessons: StudentLessonDto[] = [];
    const add = (map: Map<DateOnly, Placed[]>, date: DateOnly, item: Placed) => map.set(date, [...(map.get(date) ?? []), item]);
    for (const group of data?.groups ?? []) {
      const colour = colours.get(group.courseId) ?? 0;
      for (const lesson of group.lessons) {
        const item = { group, colour, lesson };
        lessons.push(lesson);
        add(onDay, lesson.date, item);
        // The square it left, when that is in this month too.
        if (lesson.originalDate !== lesson.date && monthKeyOf(lesson.originalDate) === data?.month) {
          add(movedAway, lesson.originalDate, item);
        }
      }
    }
    const byTime = (a: Placed, b: Placed) => a.lesson.startTime.localeCompare(b.lesson.startTime);
    onDay.forEach((list) => list.sort(byTime));
    return { onDay, movedAway, lessons };
  }, [data, colours]);

  const groups = (data?.groups ?? []).filter((g) => g.lessons.length > 0);
  const weeks = monthWeeks(shownMonth);
  const pick = (date: DateOnly | null) => {
    onPickDay();
    setPicked(date);
  };

  return (
    <>
      <div className="flex flex-1 flex-col [container-type:inline-size]">
        <div className="flex flex-1 flex-col box-wide:flex-row box-wide:gap-6">
          <div className="mb-3.5 min-w-0 box-wide:mb-0 box-wide:flex-1">
            <div className="mb-2.5 flex min-h-[1.25rem] flex-wrap gap-x-4 gap-y-1 text-sm">
              {groups.map((group) => (
                <span key={group.courseId} className="flex min-w-0 max-w-full items-center gap-1.5 font-medium text-slate-800">
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dotClass(colours.get(group.courseId) ?? 0)}`} />
                  <span className="truncate" title={group.courseName}>{group.courseName}</span>
                </span>
              ))}
              {data && groups.length === 0 && <span className="text-slate-500">{t.schedules.noLessonsInMonth}</span>}
            </div>

            {/* Beside the details the six weeks a month can take are always left room, so the page under
                the two halves does not jump from month to month. */}
            <div className="-mx-1 space-y-[3px] box-mid:mx-0 box-mid:space-y-1.5 xl:min-h-[16rem]">
              <div className={WEEK}>
                {[1, 2, 3, 4, 5, 6, 7].map((day) => (
                  <p key={day} className="text-center text-[11px] leading-4 text-slate-400 box-mid:text-xs">
                    {shortDay(t, day)}
                  </p>
                ))}
              </div>
              {weeks.map((week) => (
                <div key={week.find(Boolean)} className={WEEK}>
                  {week.map((date, i) =>
                    date ? (
                      <DayCell
                        key={date}
                        date={date}
                        today={today}
                        lessons={onDay.get(date) ?? []}
                        ghosts={movedAway.get(date) ?? []}
                        dots={groups.length > 1}
                        onPick={() => pick(date)}
                      />
                    ) : (
                      <div key={i} />
                    ),
                  )}
                </div>
              ))}
            </div>
          </div>

          <Counts lessons={lessons} today={today} hidden={!data} />
        </div>
      </div>

      {data && picked && (
        <DayPanel
          date={picked}
          today={data.today}
          lessons={onDay.get(picked) ?? []}
          ghosts={movedAway.get(picked) ?? []}
          canCharge={data.canCharge}
          busyKey={busyKey}
          error={error}
          onCharge={onCharge}
          onPick={(date) => pick(monthKeyOf(date) === data.month ? date : null)}
          onClose={() => pick(null)}
        />
      )}
    </>
  );
}

// ── A day square ────────────────────────────────────────────────────────────

const WEEK = 'grid grid-cols-7 gap-[3px] box-mid:gap-1.5';

/** What a lesson shows in its square, and the word for it in the hover text. */
function signOf(t: Dictionary, { lesson }: Placed, today: DateOnly, away: boolean): { tone: string; sign: ReactNode; word: string } {
  const mark = markOf(lesson, today);
  if (away) {
    return {
      tone: MOVED_AWAY_TONE,
      sign: <><ArrowRight className={ARROW} />{dayOf(lesson.date)}</>,
      word: t.studentLessons.movedTo(formatDayMonth(lesson.date)),
    };
  }
  if (mark === 'upcoming' && lesson.originalDate !== lesson.date) {
    return {
      tone: MOVED_IN_TONE,
      sign: <><ArrowLeft className={ARROW} />{dayOf(lesson.originalDate)}</>,
      word: t.studentLessons.movedFrom(formatDayMonth(lesson.originalDate)),
    };
  }
  switch (mark) {
    case 'upcoming':
      return { tone: UPCOMING_TONE, sign: null, word: t.studentLessons.upcoming };
    case 'notMarked':
      return { tone: markTone(mark), sign: '–', word: t.studentLessons.notMarked };
    case 'stopped':
      return { tone: STOPPED_TONE, sign: STOPPED_SIGN, word: t.paymentStops.stopped };
    default:
      return { tone: markTone(mark), sign: attendanceInitial(t, mark), word: attendanceLabel(t, mark) };
  }
}

/** Drawn, not typed: a font's own arrow is as wide as two digits, too wide for a phone's square. */
const ARROW = 'h-[7px] w-[7px] shrink-0 stroke-[4] box-mid:h-2 box-mid:w-2';

/**
 * A lesson's mark in its small square. An upcoming lesson has none. With two or more
 * groups in the month each keeps its group's dot, on the corner, where it takes no width.
 */
function Sign({ item, today, dot, away = false }: { item: Placed; today: DateOnly; dot: boolean; away?: boolean }) {
  const { t } = useI18n();
  const { tone, sign } = signOf(t, item, today, away);
  const colour = `${dotClass(item.colour)} ${away ? 'opacity-50' : ''}`;
  if (sign === null) return dot ? <span className={`my-[5px] h-2 w-2 shrink-0 rounded-full box-mid:my-1.5 ${colour}`} /> : null;

  // Uzbek "Kch" and a moved lesson's day are three characters, so they come smaller.
  const size =
    typeof sign === 'string' && sign.length === 1
      ? 'min-w-[17px] px-[3px] text-[11px] box-mid:min-w-5 box-mid:px-1 box-mid:text-xs'
      : 'px-[1px] text-[10px] tracking-tight box-mid:px-0.5 box-mid:text-[11px] box-mid:tracking-normal';
  return (
    <span
      className={`relative flex h-[18px] shrink-0 items-center justify-center rounded-[5px] font-bold leading-none ring-1 ring-inset box-mid:h-5 ${size} ${tone}`}
    >
      {sign}
      {dot && <span className={`absolute -right-0.5 -top-[3px] h-[7px] w-[7px] rounded-full box-mid:-right-[3px] box-mid:h-2 box-mid:w-2 ${colour}`} />}
    </span>
  );
}

/** A day: one line, unless it has several lessons or a sign too wide for it, and then it grows. */
function DayCell({
  date,
  today,
  lessons,
  ghosts,
  dots,
  onPick,
}: {
  date: DateOnly;
  today: DateOnly;
  lessons: Placed[];
  ghosts: Placed[];
  dots: boolean;
  onPick: () => void;
}) {
  const { t } = useI18n();
  const isToday = date === today;
  const base =
    'flex min-w-0 flex-wrap content-start items-start gap-x-px gap-y-[3px] rounded-lg border py-1.5 pl-[3px] pr-[2px] text-left text-xs leading-[18px] box-mid:pl-1.5 box-mid:pr-1 box-mid:text-sm box-mid:leading-5';
  const ring = isToday ? 'border-sky-500 bg-sky-50 ring-1 ring-sky-500' : '';

  // A day with nothing on it is plain, and nothing to open.
  if (lessons.length === 0 && ghosts.length === 0) {
    return (
      <div className={`${base} ${ring || 'border-transparent bg-slate-50'} ${isToday ? 'font-semibold text-sky-700' : 'text-slate-400'}`}>
        {dayOf(date)}
      </div>
    );
  }

  const number = lessons.length === 0 ? 'text-slate-400 line-through' : isToday ? 'text-sky-700' : 'text-slate-900';
  const hover = (item: Placed, away: boolean) =>
    `${item.group.courseName} · ${item.lesson.startTime}–${item.lesson.endTime} · ${signOf(t, item, today, away).word}`;
  return (
    <button
      type="button"
      onClick={onPick}
      title={[...lessons.map((item) => hover(item, false)), ...ghosts.map((item) => hover(item, true))].join('\n')}
      className={`${base} ${ring || (lessons.length === 0 ? 'border-slate-200 bg-slate-100' : 'border-slate-200 bg-white')} transition hover:shadow-sm`}
    >
      <span className={`font-semibold ${number}`}>{dayOf(date)}</span>
      <span className="flex flex-1 flex-wrap justify-end gap-[3px]">
        {lessons.map((item) => (
          <Sign key={lessonKey(item.lesson)} item={item} today={today} dot={dots} />
        ))}
        {ghosts.map((item) => (
          <Sign key={`away|${lessonKey(item.lesson)}`} item={item} today={today} dot={dots} away />
        ))}
      </span>
    </button>
  );
}

// ── The month's summary and key ─────────────────────────────────────────────

/** The month's lessons by mark, and attendance: came (late included) over everyone marked. */
function tally(lessons: StudentLessonDto[], today: DateOnly) {
  const count = (mark: Mark) => lessons.filter((l) => markOf(l, today) === mark).length;
  const counts: Record<Mark, number> = {
    present: count('present'),
    late: count('late'),
    absent: count('absent'),
    excused: count('excused'),
    stopped: count('stopped'),
    notMarked: count('notMarked'),
    upcoming: count('upcoming'),
  };
  const marked = counts.present + counts.late + counts.absent + counts.excused;
  const percent = marked > 0 ? Math.round(((counts.present + counts.late) / marked) * 100) : null;
  return { counts, percent };
}

/**
 * What each sign in a square means; `mark` is what the summary counts it under.
 * "Stopped" only in a month that has one: most students never meet it.
 */
function keyItems(t: Dictionary, stopped: boolean): { mark: Mark | null; tone: string; sign: ReactNode; label: string }[] {
  return [
    ...(['present', 'late', 'absent', 'excused'] as const).map((status) => ({
      mark: status,
      tone: attendanceTone(status),
      sign: attendanceInitial(t, status),
      label: attendanceLabel(t, status),
    })),
    ...(stopped ? [{ mark: 'stopped' as const, tone: STOPPED_TONE, sign: STOPPED_SIGN, label: t.paymentStops.stopped }] : []),
    { mark: 'notMarked', tone: markTone('notMarked'), sign: '–', label: t.studentLessons.notMarked },
    { mark: 'upcoming', tone: UPCOMING_TONE, sign: '', label: t.studentLessons.upcoming },
    { mark: null, tone: MOVED_AWAY_TONE, sign: <ArrowRight className="h-2.5 w-2.5 stroke-[3]" />, label: t.schedules.legend.moved },
  ];
}

function Swatch({ tone, sign }: { tone: string; sign: ReactNode }) {
  return (
    <span
      className={`inline-flex h-4 min-w-[1rem] shrink-0 items-center justify-center rounded px-0.5 text-[10px] font-semibold leading-none ring-1 ring-inset ${tone}`}
    >
      {sign}
    </span>
  );
}

/**
 * The month's attendance, then the key with how many of its lessons carry each sign.
 * Beside the calendar where the card has room for both, else under it in a line or two.
 */
function Counts({ lessons, today, hidden }: { lessons: StudentLessonDto[]; today: DateOnly; hidden: boolean }) {
  const { t } = useI18n();
  const { counts, percent } = tally(lessons, today);
  return (
    <div
      className={`flex flex-wrap items-center gap-x-3.5 gap-y-2 border-t border-slate-100 pt-3 box-wide:block box-wide:w-[11.5rem] box-wide:shrink-0 box-wide:border-l box-wide:border-t-0 box-wide:pl-6 box-wide:pt-0 ${hidden ? 'invisible' : ''}`}
    >
      <div className="flex items-baseline gap-2 box-wide:block">
        <p
          title={t.schedules.attendance}
          className={`text-lg font-semibold leading-5 box-wide:text-2xl box-wide:leading-[1.875rem] ${percent === null ? 'text-slate-400' : 'text-emerald-600'}`}
        >
          {percent === null ? '—' : `${percent}%`}
        </p>
        <p className="text-sm text-slate-600">
          <b className="text-slate-900">{lessons.length}</b> {t.schedules.lessonsWord(lessons.length)}
        </p>
      </div>
      <ul className="flex flex-wrap gap-x-3.5 gap-y-1.5 text-[13px] leading-5 text-slate-600 box-wide:mt-3.5 box-wide:grid box-wide:border-t box-wide:border-slate-100 box-wide:pt-3 box-wide:text-sm">
        {keyItems(t, counts.stopped > 0).map((item) => (
          <li key={item.label} className="flex items-center gap-1.5">
            {/* Side by side, a slot as wide as the widest sign (Uzbek "Kch"), so the words line up. */}
            <span className="flex shrink-0 box-wide:w-7">
              <Swatch tone={item.tone} sign={item.sign} />
            </span>
            <span className="min-w-0 box-wide:flex-1">{item.label}</span>
            {item.mark && (
              <b className={`tabular-nums ${counts[item.mark] > 0 ? 'text-slate-900' : 'font-normal text-slate-400'}`}>
                {counts[item.mark]}
              </b>
            )}
          </li>
        ))}
      </ul>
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
  if (lesson.stopped) return <StoppedPill />;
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
