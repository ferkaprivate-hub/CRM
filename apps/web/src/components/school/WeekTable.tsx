import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { SchoolWeekDto, WeekLessonDto } from '@edu/contracts';
import { Button } from '@/components/ui';
import { useI18n } from '@/i18n';
import { formatDayMonth, formatDayMonthShort } from '@/lib/format';
import { addDays, periodLabel, weekdayLabel } from '@/lib/school';

interface Props {
  week: SchoolWeekDto;
  onDate: (date: string) => void;
  renderLesson: (lesson: WeekLessonDto) => ReactNode;
  /** Beside the arrows: a group's class switch, for one. */
  toolbar?: ReactNode;
}

/**
 * One dated week of a school's lessons: lesson times down the side, days across.
 * It reads like the timetable, because that is what it comes from, with real dates
 * so a click can open that day's lesson and a mark can sit on the day it was given.
 */
export function WeekTable({ week, onDate, renderLesson, toolbar }: Props) {
  const { t } = useI18n();
  const first = week.days[0]?.date ?? week.from;
  const last = week.days[week.days.length - 1]?.date ?? week.to;
  const canGoBack = !week.minDate || addDays(week.from, -1) >= week.minDate;
  const canGoOn = !week.maxDate || addDays(week.to, 1) <= week.maxDate;
  const showsToday = week.from <= week.today && week.today <= week.to;
  const todayInReach =
    (!week.minDate || week.today >= week.minDate) && (!week.maxDate || week.today <= week.maxDate);

  // A lesson whose time was since removed from the school's lesson times still
  // happened, so it keeps a row at the bottom.
  const known = new Set(week.slots.map((slot) => slot.id));
  const unplaced = week.lessons.filter((lesson) => !lesson.timeSlotId || !known.has(lesson.timeSlotId));

  const cell = (date: string, lessons: WeekLessonDto[]) => (
    <td key={date} className={`px-2 py-2 align-top ${date === week.today ? 'bg-sky-50/40' : ''}`}>
      {lessons.length > 0 ? (
        <div className="space-y-1.5">
          {lessons.map((lesson) => (
            <div key={`${lesson.sessionId ?? lesson.lessonId}-${lesson.date}`}>{renderLesson(lesson)}</div>
          ))}
        </div>
      ) : (
        <span className="block px-2.5 py-3 text-xs text-slate-300">—</span>
      )}
    </td>
  );

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label={t.school.week.previous}
            title={t.school.week.previous}
            disabled={!canGoBack}
            onClick={() => onDate(addDays(week.from, -7))}
            className="rounded-lg border border-slate-200 p-1.5 text-slate-500 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft size={16} />
          </button>
          <p className="min-w-[10rem] text-center text-sm font-semibold text-slate-900">
            {formatDayMonth(first)} – {formatDayMonth(last)}
          </p>
          <button
            type="button"
            aria-label={t.school.week.next}
            title={t.school.week.next}
            disabled={!canGoOn}
            onClick={() => onDate(addDays(week.from, 7))}
            className="rounded-lg border border-slate-200 p-1.5 text-slate-500 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronRight size={16} />
          </button>
          {!showsToday && todayInReach && (
            <Button size="sm" variant="secondary" onClick={() => onDate(week.today)}>
              {t.school.week.thisWeek}
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {toolbar}
          {week.periodName && (
            <span className="text-sm text-slate-500">{periodLabel(t, { name: week.periodName })}</span>
          )}
        </div>
      </div>

      {week.lessons.length === 0 && <p className="px-5 pt-4 text-sm text-slate-400">{t.school.week.noLessons}</p>}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[42rem] table-fixed">
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              <th className="w-32 px-3 py-2.5">{t.school.schedule.time}</th>
              {week.days.map((day) => (
                <th key={day.date} className={`px-3 py-2.5 ${day.date === week.today ? 'text-sky-700' : ''}`}>
                  {weekdayLabel(t, day.weekday)}
                  <span className="block font-normal normal-case tracking-normal">{formatDayMonthShort(day.date)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {week.slots.map((slot) => (
              <tr key={slot.id}>
                <td className="px-3 py-2 align-top">
                  <p className="text-sm font-medium text-slate-700">{slot.startTime}–{slot.endTime}</p>
                  <p className="text-xs text-slate-400">
                    {t.school.timetableSetup.lessonNumber} {slot.lessonNumber}
                  </p>
                </td>
                {week.days.map((day) =>
                  cell(day.date, week.lessons.filter((l) => l.date === day.date && l.timeSlotId === slot.id)),
                )}
              </tr>
            ))}
            {unplaced.length > 0 && (
              <tr>
                <td className="px-3 py-2 align-top text-sm text-slate-400">—</td>
                {week.days.map((day) => cell(day.date, unplaced.filter((l) => l.date === day.date)))}
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
