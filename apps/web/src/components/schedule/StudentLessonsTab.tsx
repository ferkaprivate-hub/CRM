import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarDays } from 'lucide-react';
import { currentMonthKey } from '@edu/core';
import type { StudentLessonDto, StudentLessonsDto } from '@edu/contracts';
import { schedulesApi } from '@/api/schedules';
import { ApiError } from '@/api/http';
import { EmptyState, Spinner } from '@/components/ui';
import { MonthPicker } from '@/components/MonthPicker';
import { useI18n } from '@/i18n';
import { formatDayMonth } from '@/lib/format';
import { dotClass, weekdayOf } from '@/lib/schedule';
import { attendanceLabel, attendanceTone, weekdayLabel } from '@/lib/school';
import { useRefresh } from '@/queries/hooks';
import { ATTENDANCE_KEYS, qk } from '@/queries/keys';
import { useStudentLessons } from '@/queries/schedules';
import { ChargeToggle } from './ChargeToggle';

const missed = (lesson: StudentLessonDto) => lesson.status === 'absent' || lesson.status === 'excused';

/**
 * A course centre student's lessons, month by month, in every group they were
 * in: their mark on each, and on a missed lesson in a Kunlik group whether it
 * is paid for. The register itself is taken on the group's calendar; this is
 * where a missed lesson's money side can also be switched, by staff.
 */
export function StudentLessonsTab({ studentId }: { studentId: string }) {
  const { t } = useI18n();
  const [thisMonth] = useState(() => currentMonthKey('Asia/Tashkent'));
  const [month, setMonth] = useState(thisMonth);
  const { data, isLoading } = useStudentLessons(studentId, month);
  const refresh = useRefresh(ATTENDANCE_KEYS);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const queryClient = useQueryClient();
  const charge = async (courseId: string, lesson: StudentLessonDto, charged: boolean) => {
    const key = `${lesson.sessionId}|${lesson.originalDate}`;
    setBusy(key);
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

  const groups = (data?.groups ?? []).filter((g) => g.lessons.length > 0);

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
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
      ) : groups.length === 0 ? (
        <EmptyState icon={<CalendarDays size={32} />} title={t.studentLessons.empty} description="" />
      ) : (
        groups.map((group) => {
          const marked = group.lessons.filter((l) => l.status !== null);
          const came = marked.filter((l) => l.status === 'present' || l.status === 'late').length;
          return (
            <div key={group.courseId} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/60 px-5 py-3">
                <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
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
                  const key = `${lesson.sessionId}|${lesson.originalDate}`;
                  const future = lesson.date > data.today;
                  return (
                    <div key={key} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5">
                      <p className="flex items-center gap-2 text-sm text-slate-800">
                        <span className={`h-2 w-2 shrink-0 rounded-full ${dotClass(lesson.color)}`} />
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
                        ) : (
                          <span className="text-xs text-slate-400">{future ? t.studentLessons.upcoming : t.studentLessons.notMarked}</span>
                        )}
                        {group.billingType === 'daily' && missed(lesson) && (
                          <ChargeToggle
                            charged={lesson.charged ?? lesson.status === 'absent'}
                            editable={data.canCharge}
                            busy={busy === key}
                            onChange={(charged) => void charge(group.courseId, lesson, charged)}
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
