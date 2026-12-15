import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarDays, List } from 'lucide-react';
import { currentMonthKey } from '@edu/core';
import type { StudentLessonDto, StudentLessonsDto } from '@edu/contracts';
import { schedulesApi } from '@/api/schedules';
import { ApiError } from '@/api/http';
import { EmptyState, Spinner } from '@/components/ui';
import { MonthPicker } from '@/components/MonthPicker';
import { useI18n } from '@/i18n';
import { formatDayMonth } from '@/lib/format';
import { dotClass, groupColours, isMissed, lessonKey, weekdayOf } from '@/lib/schedule';
import { attendanceLabel, attendanceTone, weekdayLabel } from '@/lib/school';
import { useRefresh } from '@/queries/hooks';
import { ATTENDANCE_KEYS, qk } from '@/queries/keys';
import { useStudentLessons } from '@/queries/schedules';
import { StoppedPill } from '@/components/payment-stops/PaymentStopTag';
import { ChargeToggle } from './ChargeToggle';
import { StudentLessonCalendar } from './StudentLessonCalendar';

type View = 'calendar' | 'list';

/** Which way this browser last looked at a student's lessons. The calendar until someone picks the list. */
const VIEW_KEY = 'studentLessons.view';

function readView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'calendar';
  } catch {
    return 'calendar';
  }
}

function storeView(view: View): void {
  try {
    localStorage.setItem(VIEW_KEY, view);
  } catch {
    // A browser that keeps nothing opens on the calendar next time.
  }
}

/**
 * A course centre student's lessons, month by month, in every group they were
 * in: their mark on each, and on a missed lesson in a Kunlik group whether it
 * is paid for. A month calendar by default, or the list, as this browser last
 * chose. The register itself is taken on the group's calendar; this is where a
 * missed lesson's money side can also be switched, by staff, in either view.
 */
export function StudentLessonsTab({ studentId }: { studentId: string }) {
  const { t } = useI18n();
  const [thisMonth] = useState(() => currentMonthKey('Asia/Tashkent'));
  const [month, setMonth] = useState(thisMonth);
  const [view, setView] = useState<View>(readView);
  const { data, isLoading } = useStudentLessons(studentId, month);
  const refresh = useRefresh(ATTENDANCE_KEYS);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const colours = useMemo(() => groupColours(data?.groups ?? []), [data]);

  const queryClient = useQueryClient();
  const charge = async (courseId: string, lesson: StudentLessonDto, charged: boolean) => {
    setBusy(lessonKey(lesson));
    setError(null);
    try {
      await schedulesApi.setCharge(courseId, lesson.sessionId, lesson.originalDate, { studentId, charged });
      // Shown at once; bills and debtors catch up behind it.
      queryClient.setQueryData<StudentLessonsDto>(qk.students.lessons(studentId, { month }), (old) =>
        old && {
          ...old,
          groups: old.groups.map((g) => ({
            ...g,
            lessons: g.lessons.map((l) =>
              g.courseId === courseId && l.sessionId === lesson.sessionId && l.originalDate === lesson.originalDate
                ? { ...l, charged }
                : l,
            ),
          })),
        },
      );
      void refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.schedules.saveFailed);
    } finally {
      setBusy(null);
    }
  };
  const onCharge = (courseId: string, lesson: StudentLessonDto, charged: boolean) => void charge(courseId, lesson, charged);

  const choose = (next: View) => {
    setView(next);
    storeView(next);
  };

  const hasLessons = (data?.groups ?? []).some((g) => g.lessons.length > 0);
  const views = [
    { key: 'calendar' as const, label: t.studentLessons.calendarView, icon: <CalendarDays size={16} /> },
    { key: 'list' as const, label: t.studentLessons.listView, icon: <List size={16} /> },
  ];

  return (
    <div className="space-y-4">
      {/* Beside the compact calendar from 640 px up, rather than at the far edge of the page. */}
      <div className="flex items-center justify-between gap-2 sm:justify-start sm:gap-3">
        <div role="group" aria-label={t.studentLessons.view} className="inline-flex shrink-0 rounded-lg border border-slate-300 bg-white p-0.5">
          {views.map((item) => (
            <button
              key={item.key}
              type="button"
              aria-pressed={view === item.key}
              title={item.label}
              onClick={() => choose(item.key)}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm font-medium transition ${
                view === item.key ? 'bg-sky-600 text-white' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              {item.icon}
              <span className="sr-only sm:not-sr-only">{item.label}</span>
            </button>
          ))}
        </div>
        <MonthPicker
          value={month}
          onChange={setMonth}
          current={thisMonth}
          previousLabel={t.debtors.previousMonth}
          nextLabel={t.debtors.nextMonth}
        />
      </div>

      {error && <p className="text-sm text-rose-600">{error}</p>}

      {isLoading || !data ? (
        <Spinner />
      ) : !hasLessons ? (
        <EmptyState icon={<CalendarDays size={32} />} title={t.studentLessons.empty} description="" />
      ) : view === 'calendar' ? (
        <StudentLessonCalendar data={data} colours={colours} busyKey={busy} error={error} onCharge={onCharge} />
      ) : (
        <StudentLessonsList data={data} colours={colours} busyKey={busy} onCharge={onCharge} />
      )}
    </div>
  );
}

/** The month as a list, group by group: the view the tab had before the calendar. */
function StudentLessonsList({
  data,
  colours,
  busyKey,
  onCharge,
}: {
  data: StudentLessonsDto;
  colours: Map<string, number>;
  busyKey: string | null;
  onCharge: (courseId: string, lesson: StudentLessonDto, charged: boolean) => void;
}) {
  const { t } = useI18n();
  const groups = data.groups.filter((g) => g.lessons.length > 0);

  return (
    <>
      {groups.map((group) => {
        const marked = group.lessons.filter((l) => l.status !== null);
        const came = marked.filter((l) => l.status === 'present' || l.status === 'late').length;
        const dot = dotClass(colours.get(group.courseId) ?? 0);
        return (
          <div key={group.courseId} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/60 px-5 py-3">
              <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dot}`} />
                {group.courseName}
                {group.billingType === 'daily' && (
                  <span className="rounded-full bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700">
                    {t.groups.billingDaily}
                  </span>
                )}
              </p>
              {marked.length > 0 && <p className="text-xs text-slate-500">{t.studentLessons.came(came, marked.length)}</p>}
            </div>
            <div className="divide-y divide-slate-100">
              {group.lessons.map((lesson) => {
                const key = lessonKey(lesson);
                const future = lesson.date > data.today;
                return (
                  <div key={key} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5">
                    <p className="flex items-center gap-2 text-sm text-slate-800">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} />
                      <span className="font-medium">
                        {weekdayLabel(t, weekdayOf(lesson.date))}, {formatDayMonth(lesson.date)}
                      </span>
                      <span className="text-slate-500">
                        {lesson.startTime}–{lesson.endTime}
                      </span>
                    </p>
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {lesson.reason && <span className="hidden text-xs text-slate-500 sm:inline">{lesson.reason}</span>}
                      {lesson.status ? (
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${attendanceTone(lesson.status)}`}>
                          {attendanceLabel(t, lesson.status)}
                        </span>
                      ) : lesson.stopped ? (
                        <StoppedPill />
                      ) : (
                        <span className="text-xs text-slate-400">{future ? t.studentLessons.upcoming : t.studentLessons.notMarked}</span>
                      )}
                      {group.billingType === 'daily' && isMissed(lesson) && (
                        <ChargeToggle
                          charged={lesson.charged ?? lesson.status === 'absent'}
                          editable={data.canCharge}
                          busy={busyKey === key}
                          onChange={(charged) => onCharge(group.courseId, lesson, charged)}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </>
  );
}
