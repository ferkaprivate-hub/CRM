import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CalendarDays, ChevronDown, ChevronRight } from 'lucide-react';
import type { WeekLessonDto } from '@edu/contracts';
import { schoolApi } from '@/api/school';
import { ApiError } from '@/api/http';
import { Spinner } from '@/components/ui';
import { useI18n } from '@/i18n';
import { useCan } from '@/lib/permissions';
import { periodLabel } from '@/lib/school';
import { useGroupNow, useGroupWeek } from '@/queries/school';
import { GroupNow } from './GroupNow';
import { WeekTable } from './WeekTable';

/** Whether this browser last left the table open. Collapsed until someone opens it. */
const OPEN_KEY = 'school.groupWeek.open';

function readOpen(): boolean {
  try {
    return localStorage.getItem(OPEN_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * The lessons of a school group's classes, on the group's page. A class comes to a
 * group in the timetable screen, so a group with none says where to do that.
 *
 * Collapsed, it says what each class is doing now and what comes next; the
 * table is one click away, and the choice is remembered on this browser.
 */
export function GroupWeek({ courseId }: { courseId: string }) {
  const { t } = useI18n();
  const can = useCan();
  const navigate = useNavigate();
  const [date, setDate] = useState<string | null>(null);
  const [classId, setClassId] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(readOpen);
  const { data: week, isLoading } = useGroupWeek(courseId, { date, classId });
  const hasClasses = (week?.classes.length ?? 0) > 0;
  const { data: now } = useGroupNow(courseId, hasClasses && !expanded);

  const toggle = () => {
    const next = !expanded;
    setExpanded(next);
    try {
      localStorage.setItem(OPEN_KEY, next ? '1' : '0');
    } catch {
      // Private windows and blocked storage just forget the choice.
    }
  };

  const open = async (lesson: WeekLessonDto) => {
    const backTo = { state: { backTo: `/groups/${courseId}` } };
    if (lesson.sessionId) {
      navigate(`/school/lesson/${lesson.sessionId}`, backTo);
      return;
    }
    if (!lesson.lessonId) return;
    setOpening(true);
    setError(null);
    try {
      const created = await schoolApi.openSession({ lessonId: lesson.lessonId, date: lesson.date });
      navigate(`/school/lesson/${created.id}`, backTo);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.school.week.openFailed);
    } finally {
      setOpening(false);
    }
  };

  if (isLoading || !week) return <div className="mb-6"><Spinner /></div>;

  if (week.classes.length === 0) {
    return (
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <CalendarDays size={20} className="mt-0.5 shrink-0 text-slate-400" />
          <div>
            <p className="text-sm font-semibold text-slate-900">{t.school.week.noClassTitle}</p>
            <p className="mt-0.5 text-sm text-slate-500">{t.school.week.noClassBody}</p>
          </div>
        </div>
        {can('schedule.view') && (
          <Link to="/school/schedule" className="text-sm font-medium text-sky-700 hover:underline">
            {t.school.week.openTimetable}
          </Link>
        )}
      </div>
    );
  }

  return (
    <div className="mb-6">
      <div className="mb-3 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={toggle}
          aria-expanded={expanded}
          className="flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-slate-500 transition hover:text-slate-900"
        >
          {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
          {t.school.week.title}
        </button>
        <div className="flex items-center gap-3">
          {!expanded && week.periodName && (
            <span className="text-sm text-slate-500">{periodLabel(t, { name: week.periodName })}</span>
          )}
          <button type="button" onClick={toggle} className="text-sm font-medium text-sky-700 hover:underline">
            {expanded ? t.school.week.hideTable : t.school.week.showTable}
          </button>
        </div>
      </div>
      {!expanded ? (
        <GroupNow now={now} onOpen={(lesson) => void open(lesson)} opening={opening} />
      ) : (
        <WeekTable
          week={week}
          onDate={setDate}
          toolbar={
            week.classes.length > 1 ? (
              <div className="flex gap-1 rounded-lg border border-slate-200 p-0.5">
                {week.classes.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={item.id === week.classId}
                    onClick={() => setClassId(item.id)}
                    className={`rounded-md px-3 py-1 text-sm font-medium transition ${
                      item.id === week.classId ? 'bg-sky-50 text-sky-700' : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    {item.name}
                  </button>
                ))}
              </div>
            ) : (
              <span className="text-sm font-medium text-slate-700">{week.classes[0].name}</span>
            )
          }
          renderLesson={(lesson) => {
            const body = (
              <>
                <p className={`truncate text-sm font-medium ${lesson.status === 'cancelled' ? 'text-slate-400 line-through' : 'text-slate-900'}`}>
                  {lesson.subjectName}
                </p>
                <p className="truncate text-xs text-slate-500">
                  {lesson.teacherName ?? t.school.common.noTeacher}
                  {lesson.room ? ` · ${lesson.room}` : ''}
                </p>
              </>
            );
            return lesson.canOpen ? (
              <button
                type="button"
                disabled={opening}
                onClick={() => void open(lesson)}
                className="w-full rounded-lg border border-sky-100 bg-sky-50/70 px-2.5 py-2 text-left transition hover:border-sky-300 hover:bg-sky-50"
              >
                {body}
              </button>
            ) : (
              <div className="rounded-lg border border-slate-100 bg-slate-50/70 px-2.5 py-2">{body}</div>
            );
          }}
        />
      )}
      {error && <p className="mt-2 text-sm text-rose-600">{error}</p>}
    </div>
  );
}
