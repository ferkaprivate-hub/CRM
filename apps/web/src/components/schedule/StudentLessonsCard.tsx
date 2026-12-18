import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { UserCheck } from 'lucide-react';
import { currentMonthKey } from '@edu/core';
import type { StudentLessonDto, StudentLessonsDto } from '@edu/contracts';
import { schedulesApi } from '@/api/schedules';
import { ApiError } from '@/api/http';
import { Button } from '@/components/ui';
import { MonthPicker } from '@/components/MonthPicker';
import { useI18n } from '@/i18n';
import { groupColours, lessonKey } from '@/lib/schedule';
import { useRefresh } from '@/queries/hooks';
import { ATTENDANCE_KEYS, qk } from '@/queries/keys';
import { useStudentLessons } from '@/queries/schedules';
import { StudentLessonCalendar } from './StudentLessonCalendar';

/**
 * A course centre student's lessons, month by month, in every group they were in,
 * always in sight beside their details. The register itself is taken on the group's
 * calendar; a missed lesson's money side in a Kunlik group can also be switched here,
 * by staff, in the day's window.
 */
export function StudentLessonsCard({ studentId }: { studentId: string }) {
  const { t } = useI18n();
  const [thisMonth] = useState(() => currentMonthKey('Asia/Tashkent'));
  const [month, setMonth] = useState(thisMonth);
  // The month before stays, dimmed, until the chosen one has come.
  const { data, isError, isPlaceholderData, refetch } = useStudentLessons(studentId, month);
  const failed = isError && !data;
  const loading = !failed && (!data || isPlaceholderData);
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

  return (
    <section className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-5">
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-base font-semibold text-slate-900 sm:gap-2">
          <UserCheck size={18} className="shrink-0 text-slate-500" /> {t.schedules.attendance}
        </h2>
        <div className="ml-auto">
          <MonthPicker
            inCorner
            value={month}
            onChange={setMonth}
            current={thisMonth}
            previousLabel={t.schedules.previousMonth}
            nextLabel={t.schedules.nextMonth}
          />
        </div>
      </div>

      {error && <p className="mb-2.5 text-sm text-rose-600">{error}</p>}

      <div aria-busy={loading} className="relative flex flex-1 flex-col">
        <div
          className={`flex flex-1 flex-col transition-opacity ${
            failed ? 'invisible' : isPlaceholderData ? 'pointer-events-none opacity-50 delay-150' : ''
          }`}
        >
          <StudentLessonCalendar
            key={data?.month ?? month}
            month={month}
            data={data}
            colours={colours}
            busyKey={busy}
            error={error}
            onCharge={(courseId, lesson, charged) => void charge(courseId, lesson, charged)}
            onPickDay={() => setError(null)}
          />
        </div>
        {/* Over the hidden calendar, so the card keeps its height. */}
        {failed && (
          <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center text-sm text-rose-600">
            {t.studentLessons.loadFailed}
            <Button variant="secondary" size="sm" onClick={() => void refetch()}>
              {t.studentLessons.retry}
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
