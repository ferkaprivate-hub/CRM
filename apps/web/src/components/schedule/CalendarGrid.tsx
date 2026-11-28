import type { AttendanceCountsDto, DateOnly, LessonState } from '@edu/contracts';
import { useI18n } from '@/i18n';
import { formatDayMonthShort } from '@/lib/format';
import { buildCalendar, dotClass } from '@/lib/schedule';
import { shortDay } from '@/lib/sessions';

/** What a date square needs to know about one thing on that date. */
export interface CalendarItem {
  date: DateOnly;
  color: number;
  startTime: string;
  state: LessonState | 'movedAway';
  attendance: AttendanceCountsDto | null;
  /** Where it came from, on a lesson moved here from another date. */
  movedFrom: DateOnly | null;
  /** Where it went, on the crossed-out square a moved lesson left behind. */
  movedTo: DateOnly | null;
}

interface Tone {
  box: string;
  caption: string;
}

const TONES = {
  allCame: { box: 'border-emerald-200 bg-emerald-50', caption: 'text-emerald-700' },
  someMissed: { box: 'border-amber-200 bg-amber-50', caption: 'text-amber-700' },
  notTaken: { box: 'border-rose-200 bg-rose-50', caption: 'text-rose-700' },
  today: { box: 'border-sky-500 bg-sky-50 ring-1 ring-sky-500', caption: 'text-sky-700' },
  upcoming: { box: 'border-slate-200 bg-white', caption: 'text-slate-500' },
  unrecorded: { box: 'border-slate-200 bg-white', caption: 'text-slate-400' },
  movedAway: { box: 'border-slate-200 bg-slate-100', caption: 'text-slate-400' },
  movedIn: { box: 'border-violet-200 bg-violet-50', caption: 'text-violet-700' },
} satisfies Record<string, Tone>;

function everyoneCame(attendance: AttendanceCountsDto | null): boolean {
  return Boolean(attendance) && attendance!.absent + attendance!.excused === 0;
}

/**
 * Three weekdays leave room for a full caption even on a phone, and five still do
 * on a wider screen. Past that a square is too narrow, and "Not taken" would be
 * cut off halfway through a word.
 */
type Fit = 'roomy' | 'medium' | 'tight';

const FULL_CAPTION: Record<Fit, string> = { roomy: 'inline', medium: 'hidden sm:inline', tight: 'hidden' };
const SHORT_CAPTION: Record<Fit, string> = { roomy: 'hidden', medium: 'inline sm:hidden', tight: 'inline' };

interface TileProps {
  date: DateOnly;
  items: CalendarItem[];
  today: DateOnly;
  /** Which caption fits, by how many weekdays share the width. */
  fit: Fit;
  onPick?: () => void;
}

function DateTile({ date, items, today, fit, onPick }: TileProps) {
  const { t } = useI18n();
  const lessons = items.filter((i) => i.state !== 'movedAway');
  const isToday = date === today;
  const single = lessons.length === 1 ? lessons[0] : null;
  const ghost = lessons.length === 0 ? items[0] : null;

  let tone: Tone = TONES.upcoming;
  let caption = '';
  let short: string | null = null;
  const dayOf = (iso: DateOnly) => String(Number(iso.slice(8)));
  if (ghost) {
    tone = TONES.movedAway;
    caption = ghost.movedTo ? `→ ${formatDayMonthShort(ghost.movedTo)}` : '';
    short = ghost.movedTo ? `→ ${dayOf(ghost.movedTo)}` : '';
  } else if (single) {
    if (single.state === 'taken') {
      const came = single.attendance ? single.attendance.present + single.attendance.late : 0;
      tone = everyoneCame(single.attendance) ? TONES.allCame : TONES.someMissed;
      caption = `${came}/${single.attendance?.total ?? 0}`;
    } else if (single.state === 'notTaken') {
      tone = TONES.notTaken;
      caption = t.schedules.notTaken;
      short = t.schedules.notTakenShort;
    } else if (single.state === 'unrecorded') {
      tone = TONES.unrecorded;
      caption = single.startTime;
    } else if (single.movedFrom) {
      tone = TONES.movedIn;
      caption = `← ${formatDayMonthShort(single.movedFrom)}`;
      short = `← ${dayOf(single.movedFrom)}`;
    } else if (!isToday) {
      caption = single.startTime;
    }
  } else {
    tone = lessons.some((l) => l.state === 'notTaken') ? TONES.notTaken : TONES.movedIn;
    caption = t.schedules.lessonsOnDay(lessons.length);
    short = `×${lessons.length}`;
  }
  if (isToday) {
    tone = TONES.today;
    if (single && single.state !== 'taken') {
      caption = `${t.schedules.today} ${single.startTime}`;
      short = t.schedules.today;
    }
  }

  const day = Number(date.slice(8));
  return (
    <button
      type="button"
      onClick={onPick}
      disabled={!onPick}
      className={`flex h-14 min-w-0 flex-col justify-between rounded-xl border p-2 text-left transition enabled:hover:shadow-sm disabled:cursor-default ${tone.box}`}
    >
      <span className="flex items-start justify-between gap-1">
        <span className={`text-sm font-semibold leading-none ${ghost ? 'text-slate-400 line-through' : 'text-slate-900'}`}>{day}</span>
        {!ghost && (
          <span className="flex shrink-0 gap-0.5">
            {lessons.map((lesson, i) => (
              <span key={i} className={`h-2 w-2 rounded-full ${dotClass(lesson.color)}`} />
            ))}
          </span>
        )}
      </span>
      <span className={`truncate text-[11px] font-medium leading-none ${tone.caption}`}>
        <span className={FULL_CAPTION[fit]}>{caption}</span>
        <span className={SHORT_CAPTION[fit]}>{short ?? caption}</span>
      </span>
    </button>
  );
}

interface Props {
  items: CalendarItem[];
  today: DateOnly;
  onPick?: (date: DateOnly) => void;
}

/** Only the weekdays with lessons get a column, so the month reads as a list of real lesson days. */
export function CalendarGrid({ items, today, onPick }: Props) {
  const { t } = useI18n();
  const { columns, rows } = buildCalendar(items);
  const fit: Fit = columns.length <= 3 ? 'roomy' : columns.length <= 5 ? 'medium' : 'tight';
  const template = { gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` };

  return (
    <div className="space-y-1.5">
      <div className="grid gap-1.5" style={template}>
        {columns.map((day) => (
          <p key={day} className="text-center text-xs text-slate-400">{shortDay(t, day)}</p>
        ))}
      </div>
      {rows.map((row) => (
        <div key={row.key} className="grid gap-1.5" style={template}>
          {row.cells.map((cell, i) =>
            cell ? (
              <DateTile
                key={cell.date}
                date={cell.date}
                items={cell.items}
                today={today}
                fit={fit}
                onPick={onPick ? () => onPick(cell.date) : undefined}
              />
            ) : (
              <div key={i} />
            ),
          )}
        </div>
      ))}
    </div>
  );
}
