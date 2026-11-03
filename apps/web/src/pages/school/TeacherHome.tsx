import { BookOpen, CalendarDays, ClipboardList, Users } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button, EmptyState, PageHeader, Spinner } from '@/components/ui';
import { TodaysLessons } from '@/pages/school/LessonJournal';
import { TimetableGrid } from '@/components/school/TimetableGrid';
import { useI18n } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { MyGroupLessons } from '@/pages/MyLessons';
import { useMyLessons } from '@/queries/schedules';
import { useSchoolSettings, useTeacherHome, useTimeSlots } from '@/queries/school';

/** What a teacher sees when they sign in: their classes and their week. */
export function TeacherHome() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data: home, isLoading } = useTeacherHome();
  const { data: slots } = useTimeSlots();
  const { data: settings } = useSchoolSettings();
  const { data: groupLessons } = useMyLessons();

  if (isLoading) return <Spinner />;

  const assignments = home?.assignments ?? [];
  const students = new Map<string, number>();
  for (const a of assignments) students.set(a.classId, a.studentCount);
  const totalStudents = [...students.values()].reduce((sum, n) => sum + n, 0);

  const stats = [
    { label: t.school.teacherHome.myClasses, value: students.size, icon: <Users size={22} />, tone: 'bg-sky-50 text-sky-600' },
    {
      label: t.school.teacherHome.mySubjects,
      value: new Set(assignments.map((a) => a.subjectId)).size,
      icon: <BookOpen size={22} />,
      tone: 'bg-teal-50 text-teal-600',
    },
    { label: t.school.teacherHome.totalStudents, value: totalStudents, icon: <Users size={22} />, tone: 'bg-indigo-50 text-indigo-600' },
    {
      label: t.school.teacherHome.lessonsThisWeek,
      value: home?.lessons.length ?? 0,
      icon: <CalendarDays size={22} />,
      tone: 'bg-emerald-50 text-emerald-600',
    },
  ];

  return (
    <div>
      <PageHeader
        title={t.school.teacherHome.welcome(home?.fullName ?? user?.fullName ?? '')}
        subtitle={t.school.teacherHome.subtitle}
      />

      {assignments.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <EmptyState
            icon={<ClipboardList size={32} />}
            title={t.school.teacherHome.noAssignments}
            description={t.school.teacherHome.noAssignmentsBody}
          />
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {stats.map((s) => (
              <div key={s.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${s.tone}`}>{s.icon}</div>
                <p className="mt-4 text-2xl font-bold text-slate-900">{s.value}</p>
                <p className="mt-1 text-sm text-slate-500">{s.label}</p>
              </div>
            ))}
          </div>

          <div>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
              {t.school.journal.todaysLessons}
            </h2>
            <TodaysLessons rows={home?.today ?? []} />
          </div>

          <div>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
              {t.school.teacherHome.myClasses}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {assignments.map((a) => (
                <div key={a.assignmentId} className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900">
                      {a.subjectName} · {a.className}
                    </p>
                    <p className="text-sm text-slate-500">{t.school.classes.studentsCount(a.studentCount)}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => navigate(`/school/grades?classId=${a.classId}&subjectId=${a.subjectId}`)}
                  >
                    {t.school.teacherHome.openJournal}
                  </Button>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
              {t.school.schedule.mySchedule}
            </h2>
            {(home?.lessons ?? []).length === 0 || (slots ?? []).length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
                <EmptyState icon={<CalendarDays size={32} />} title={t.school.schedule.mySchedule} description={t.school.schedule.noLessons} />
              </div>
            ) : (
              <TimetableGrid slots={slots ?? []} workingDays={settings?.workingDays ?? []} lessons={home?.lessons ?? []} showClass />
            )}
          </div>
        </div>
      )}

      {groupLessons && groupLessons.groups.length > 0 && (
        <div className="mt-6">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">{t.schedules.my.groups}</h2>
          <MyGroupLessons home={groupLessons} />
        </div>
      )}
    </div>
  );
}
