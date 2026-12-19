import { useState } from 'react';
import { BookOpen, Check, Lock } from 'lucide-react';
import type { MyLessonDto, MyLessonsDto } from '@edu/contracts';
import { AttendanceCalendar } from '@/components/schedule/AttendanceCalendar';
import { AttendanceWindow } from '@/components/schedule/AttendanceWindow';
import { Button, EmptyState, PageHeader, Spinner } from '@/components/ui';
import { useI18n } from '@/i18n';
import { formatDayMonth } from '@/lib/format';
import { dotClass } from '@/lib/schedule';
import { useAuth } from '@/lib/auth';
import { useCan } from '@/lib/permissions';
import { useMyLessons } from '@/queries/schedules';

/**
 * A teacher's lessons today, the groups they teach, and the calendar of whichever
 * group is chosen. Only ever their own: the server answers *not found* to anything
 * else, and no fees or payments come along.
 */
export function MyGroupLessons({ home }: { home: MyLessonsDto }) {
  const { t } = useI18n();
  const can = useCan();
  const [chosen, setChosen] = useState<string | null>(home.lessons[0]?.courseId ?? home.groups[0]?.id ?? null);
  const [open, setOpen] = useState<MyLessonDto | null>(null);
  const canMark = can('myLessons.attendance', 'groups.attendance');
  // Only a teacher account's register closes at 21:00.
  const isTeacher = useAuth().user?.role === 'teacher';

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(24rem,1.1fr)]">
      <div className="min-w-0 space-y-6">
        <section className="space-y-3">
          {home.lessons.length === 0 && (
            <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500 shadow-sm">
              {t.schedules.my.noneToday}
            </p>
          )}
          {home.lessons.map((lesson) => (
            <div key={`${lesson.sessionId}|${lesson.originalDate}`} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="flex items-center gap-2 font-semibold text-slate-900">
                <span className={`h-2.5 w-2.5 rounded-full ${dotClass(lesson.color)}`} />
                {lesson.courseName}
              </p>
              <p className="mt-0.5 text-sm text-slate-500">
                {[`${lesson.startTime}–${lesson.endTime}`, lesson.roomName].filter(Boolean).join(' · ')}
              </p>
              <div className="mt-3 flex items-center justify-between gap-2">
                {lesson.attendanceClosed && lesson.state !== 'taken' ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                    <Lock size={12} /> {t.schedules.my.closed}
                  </span>
                ) : (
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                    {lesson.state === 'taken'
                      ? t.school.attendance.completed
                      : isTeacher && lesson.attendanceClosesAt
                        ? t.schedules.my.notTakenUntil(lesson.attendanceClosesAt)
                        : t.schedules.notTaken}
                  </span>
                )}
                {/* After 21:00 the register opens to be read, not marked (the owner's decision of 2026-12-12). */}
                {canMark && (
                  <Button
                    size="sm"
                    variant={lesson.state === 'taken' || lesson.attendanceClosed ? 'secondary' : 'primary'}
                    onClick={() => setOpen(lesson)}
                  >
                    {lesson.attendanceClosed ? <Lock size={15} /> : <Check size={15} />}{' '}
                    {lesson.state === 'taken' || lesson.attendanceClosed ? t.schedules.my.openAttendance : t.schedules.my.takeAttendance}
                  </Button>
                )}
              </div>
            </div>
          ))}
        </section>

        <section>
          <h2 className="mb-3 text-sm font-semibold text-slate-900">{t.schedules.my.groups}</h2>
          <div className="space-y-2">
            {home.groups.map((group) => (
              <button
                key={group.id}
                type="button"
                onClick={() => setChosen(group.id)}
                className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-sm transition ${
                  chosen === group.id ? 'border-sky-500 bg-sky-50' : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <span className="min-w-0 truncate font-medium text-slate-900">{group.name}</span>
                <span className="shrink-0 text-slate-500">{t.schedules.my.students(group.studentCount)}</span>
              </button>
            ))}
          </div>
        </section>
      </div>

      {chosen && (
        <div className="min-w-0">
          <AttendanceCalendar courseId={chosen} />
        </div>
      )}

      {open && <AttendanceWindow courseId={open.courseId} lessons={[open]} onClose={() => setOpen(null)} />}
    </div>
  );
}

export function MyLessons() {
  const { t } = useI18n();
  const { data: home, isLoading } = useMyLessons();

  if (isLoading) return <Spinner />;

  return (
    <div>
      <PageHeader
        title={t.schedules.my.title}
        subtitle={home ? `${t.schedules.today}, ${formatDayMonth(home.today)}` : undefined}
      />
      {!home || home.groups.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <EmptyState icon={<BookOpen size={32} />} title={t.schedules.my.noGroupsTitle} description={t.schedules.my.noGroupsBody} />
        </div>
      ) : (
        <MyGroupLessons home={home} />
      )}
    </div>
  );
}
