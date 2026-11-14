import type { ReactNode } from 'react';
import type { ClassNowDto, GroupNowDto, WeekLessonDto } from '@edu/contracts';
import { Spinner } from '@/components/ui';
import { useI18n, type Dictionary } from '@/i18n';
import { formatDayMonth } from '@/lib/format';
import { addDays, weekdayLabel } from '@/lib/school';
import { weekdayOf } from '@/lib/schedule';

const minutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** "08:00", "Ertaga, 08:00" or "Dushanba, 16-noyabr, 08:00". */
function when(t: Dictionary, lesson: WeekLessonDto, today: string): string {
  const time = lesson.startTime ?? '';
  if (lesson.date === today) return time;
  if (lesson.date === addDays(today, 1)) return `${t.school.week.tomorrow}, ${time}`;
  return `${weekdayLabel(t, weekdayOf(lesson.date))}, ${formatDayMonth(lesson.date)}, ${time}`;
}

/** Subject, teacher and room, as the table's squares say them. */
function who(t: Dictionary, lesson: WeekLessonDto): string {
  return [lesson.subjectName, lesson.teacherName ?? t.school.common.noTeacher, lesson.room].filter(Boolean).join(' · ');
}

function ClassLine({
  item,
  now,
  onOpen,
  opening,
}: {
  item: ClassNowDto;
  now: GroupNowDto;
  onOpen: (lesson: WeekLessonDto) => void;
  opening: boolean;
}) {
  const { t } = useI18n();
  const w = t.school.week;
  const { current, next } = item;

  let headline: ReactNode;
  if (current) {
    const left = current.endTime ? minutes(current.endTime) - minutes(now.time) : null;
    const body = (
      <>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-900">
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">{w.now}</span>
          <span className="font-medium">
            {[current.lessonNumber ? w.lessonNo(current.lessonNumber) : null, `${current.startTime}–${current.endTime}`]
              .filter(Boolean)
              .join(' · ')}
          </span>
          {left !== null && left > 0 && <span className="text-slate-500">· {w.minutesLeft(left)}</span>}
        </p>
        <p className="mt-0.5 truncate text-sm text-slate-600">{who(t, current)}</p>
      </>
    );
    headline = current.canOpen ? (
      <button
        type="button"
        disabled={opening}
        onClick={() => onOpen(current)}
        className="-mx-2 block w-[calc(100%+1rem)] rounded-lg px-2 py-1 text-left transition hover:bg-sky-50"
      >
        {body}
      </button>
    ) : (
      <div>{body}</div>
    );
  } else {
    const text =
      item.state === 'break' && next
        ? w.breakNow(next.startTime ?? '')
        : item.state === 'beforeLessons' && next
          ? w.startsAt(next.startTime ?? '')
          : item.state === 'finished'
            ? w.finishedToday
            : w.dayOff;
    headline = <p className="text-sm font-medium text-slate-900">{text}</p>;
  }

  return (
    <div className="flex flex-col gap-1.5 p-4 sm:flex-row sm:gap-4">
      <span className="w-14 shrink-0 pt-0.5 text-sm font-semibold text-slate-900">{item.className}</span>
      <div className="min-w-0 flex-1 space-y-1.5">
        {headline}
        {next ? (
          <p className="truncate text-sm text-slate-500">
            <span className="font-medium text-slate-700">{w.after}</span>{' '}
            {[when(t, next, now.today), next.lessonNumber ? w.lessonNo(next.lessonNumber) : null, who(t, next)]
              .filter(Boolean)
              .join(' · ')}
          </p>
        ) : (
          <p className="text-sm text-slate-500">{w.nothingSoon}</p>
        )}
      </div>
    </div>
  );
}

/**
 * The collapsed form of a school group's week: what each of its classes is
 * doing now and what comes next, by the server's clock.
 */
export function GroupNow({
  now,
  onOpen,
  opening,
}: {
  now: GroupNowDto | undefined;
  onOpen: (lesson: WeekLessonDto) => void;
  opening: boolean;
}) {
  if (!now) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <Spinner />
      </div>
    );
  }
  return (
    <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white shadow-sm">
      {now.classes.map((item) => (
        <ClassLine key={item.classId} item={item} now={now} onOpen={onOpen} opening={opening} />
      ))}
    </div>
  );
}
