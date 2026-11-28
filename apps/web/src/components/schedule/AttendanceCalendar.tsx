import { useMemo, useState } from 'react';
import { CalendarCog, CalendarDays, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { addMonths } from '@edu/core';
import type { CalendarLessonDto, CalendarMonthDto } from '@edu/contracts';
import { Button, Spinner } from '@/components/ui';
import { useI18n } from '@/i18n';
import { formatMonth } from '@/lib/format';
import { useCan } from '@/lib/permissions';
import { useCalendar } from '@/queries/schedules';
import { AttendanceWindow, type LessonRef } from './AttendanceWindow';
import { CalendarGrid, type CalendarItem } from './CalendarGrid';

/** The lessons of a month, and the squares moved lessons left behind, for the grid. */
function calendarItems(data: CalendarMonthDto): CalendarItem[] {
  return [
    ...data.lessons.map((lesson) => ({
      date: lesson.date,
      color: lesson.color,
      startTime: lesson.startTime,
      state: lesson.state,
      attendance: lesson.attendance,
      movedFrom: lesson.originalDate !== lesson.date ? lesson.originalDate : null,
      movedTo: null,
    })),
    ...data.movedAway.map((ghost) => ({
      date: ghost.originalDate,
      color: ghost.color,
      startTime: '',
      state: 'movedAway' as const,
      attendance: null,
      movedFrom: null,
      movedTo: ghost.movedTo,
    })),
  ];
}

function Legend() {
  const { t } = useI18n();
  const items = [
    { tone: 'bg-emerald-500', label: t.schedules.legend.allCame },
    { tone: 'bg-amber-500', label: t.schedules.legend.someMissed },
    { tone: 'bg-rose-500', label: t.schedules.legend.notTaken },
    { tone: 'bg-slate-300', label: t.schedules.legend.moved },
  ];
  return (
    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
      {items.map((item) => (
        <span key={item.label} className="flex items-center gap-1.5 text-xs text-slate-500">
          <span className={`h-2.5 w-2.5 rounded-sm ${item.tone}`} />
          {item.label}
        </span>
      ))}
    </div>
  );
}

function MonthSummary({ data }: { data: CalendarMonthDto }) {
  const { t } = useI18n();
  const { summary } = data;
  const dot = <span className="text-slate-300"> · </span>;
  return (
    <p className="text-sm text-slate-600">
      <b className="text-slate-900">{summary.lessons}</b> {t.schedules.lessonsWord(summary.lessons)}
      {dot}
      <b className="text-slate-900">{summary.held}</b> {t.schedules.heldWord(summary.held)}
      {summary.attendancePercent !== null && (
        <>
          {dot}
          {t.schedules.attendanceWord} <b className="text-emerald-600">{summary.attendancePercent}%</b>
        </>
      )}
      {summary.notTaken > 0 && (
        <>
          {dot}
          <span className="text-rose-600">
            {summary.notTaken} {t.schedules.notTakenWord(summary.notTaken)}
          </span>
        </>
      )}
    </p>
  );
}

interface Props {
  courseId: string;
  /** Opens the big window. Left out where managing is not on offer, as on a teacher's page. */
  onManage?: () => void;
  onAdd?: () => void;
  /** Reschedule the lesson a window is open on. */
  onMoveLesson?: (lesson: CalendarLessonDto) => void;
}

/** The card beside a group: its month of lessons, and the way in to attendance. */
export function AttendanceCalendar({ courseId, onManage, onAdd, onMoveLesson }: Props) {
  const { t } = useI18n();
  const can = useCan();
  const [month, setMonth] = useState<string | null>(null);
  const [picked, setPicked] = useState<LessonRef[] | null>(null);
  const { data, isLoading } = useCalendar(courseId, month);
  const manage = can('groups.schedules');

  const items = useMemo(() => (data ? calendarItems(data) : []), [data]);

  const pickDate = (date: string) => {
    if (!data) return;
    const here: LessonRef[] = data.lessons
      .filter((lesson) => lesson.date === date)
      .map(({ sessionId, originalDate, color, startTime, endTime, teacherName }) => ({
        sessionId,
        originalDate,
        color,
        startTime,
        endTime,
        teacherName,
      }));
    if (here.length > 0) {
      setPicked(here);
      return;
    }
    // A crossed-out date opens the lesson it points to, wherever that went.
    const ghost = data.movedAway.find((g) => g.originalDate === date);
    if (ghost) {
      setPicked([
        {
          sessionId: ghost.sessionId,
          originalDate: ghost.originalDate,
          color: ghost.color,
          startTime: '',
          endTime: '',
          teacherName: null,
        },
      ]);
    }
  };

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <Spinner />
      </div>
    );
  }

  // No schedule at all: a message and one button, rather than an empty calendar.
  if (!data || data.firstMonth === null) {
    return (
      <div className="flex h-full flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="mb-4 rounded-full bg-slate-100 p-4 text-slate-400">
          <CalendarDays size={28} />
        </div>
        <h3 className="text-base font-semibold text-slate-900">{t.schedules.noScheduleTitle}</h3>
        <p className="mt-1 max-w-xs text-sm text-slate-500">{t.schedules.noScheduleBody}</p>
        {manage && onAdd && (
          <Button className="mt-4" onClick={onAdd}>
            <Plus size={16} /> {t.schedules.add}
          </Button>
        )}
      </div>
    );
  }

  const canGoBack = data.month > data.firstMonth;
  const canGoOn = data.lastMonth !== null && data.month < data.lastMonth;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900">{t.schedules.attendance}</h2>
        {manage && onManage && (
          <Button variant="secondary" size="sm" onClick={onManage}>
            <CalendarCog size={15} /> {t.schedules.manage}
          </Button>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between">
        <button
          type="button"
          aria-label={t.schedules.previousMonth}
          disabled={!canGoBack}
          onClick={() => setMonth(addMonths(data.month, -1))}
          className="rounded-lg border border-slate-200 p-1 text-slate-500 transition hover:bg-slate-50 disabled:opacity-30"
        >
          <ChevronLeft size={16} />
        </button>
        <p className="text-sm font-semibold text-slate-900">{formatMonth(data.month)}</p>
        <button
          type="button"
          aria-label={t.schedules.nextMonth}
          disabled={!canGoOn}
          onClick={() => setMonth(addMonths(data.month, 1))}
          className="rounded-lg border border-slate-200 p-1 text-slate-500 transition hover:bg-slate-50 disabled:opacity-30"
        >
          <ChevronRight size={16} />
        </button>
      </div>

      <div className="mt-3">
        {items.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">{t.schedules.noLessonsInMonth}</p>
        ) : (
          <CalendarGrid items={items} today={data.today} onPick={pickDate} />
        )}
      </div>

      <div className="mt-4 border-t border-slate-100 pt-3">
        <MonthSummary data={data} />
        <Legend />
      </div>

      {picked && (
        <AttendanceWindow
          courseId={courseId}
          lessons={picked}
          onClose={() => setPicked(null)}
          onMove={
            manage && onMoveLesson
              ? (lesson) => {
                  setPicked(null);
                  onMoveLesson(lesson);
                }
              : undefined
          }
        />
      )}
    </div>
  );
}
