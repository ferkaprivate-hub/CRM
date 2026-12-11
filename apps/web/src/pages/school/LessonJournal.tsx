import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarDays, CheckCircle2, ClipboardList, Circle } from 'lucide-react';
import type { LessonSessionDto } from '@edu/contracts';
import { schoolApi } from '@/api/school';
import { ApiError } from '@/api/http';
import { Button, EmptyState, Input, PageHeader, Select, Spinner } from '@/components/ui';
import { useI18n } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { formatDate } from '@/lib/format';
import { addDays, lessonTypeLabel, todayIso } from '@/lib/school';
import {
  pickDefaultYear,
  useAcademicYears,
  useLessonJournal,
  useSchoolClasses,
  useSchoolSubjects,
} from '@/queries/school';
import { useTeachers } from '@/queries/hooks';
import { phoneCardLabels } from '@/lib/phoneCards';

type Tab = 'today' | 'previous' | 'future';

/** How many days each tab reaches; the server caps a range at 62 days. */
const SPAN = 13;

function rangeFor(tab: Tab, today: string): { from: string; to: string } {
  if (tab === 'previous') return { from: addDays(today, -SPAN), to: addDays(today, -1) };
  if (tab === 'future') return { from: addDays(today, 1), to: addDays(today, SPAN) };
  return { from: today, to: today };
}

/**
 * Every lesson, day by day.
 *
 * The rows are not all database records: a lesson the timetable promises shows
 * here before anyone has touched it, and only becomes a stored lesson when it
 * is opened. That is why "Open" can create something — and why a teacher never
 * has to ask anyone to generate their week first.
 */
export function LessonJournal() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isTeacher = user?.role === 'teacher';
  const [params, setParams] = useSearchParams();
  const today = todayIso();

  const tab = (params.get('tab') as Tab) ?? 'today';
  const classId = params.get('classId') ?? '';
  const subjectId = params.get('subjectId') ?? '';
  const teacherId = params.get('teacherId') ?? '';
  const state = (params.get('state') as 'all' | 'pending' | 'done') ?? 'all';
  const setParam = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true });
  };

  const range = useMemo(() => {
    const custom = { from: params.get('from') ?? '', to: params.get('to') ?? '' };
    if (custom.from && custom.to) return custom;
    return rangeFor(tab, today);
  }, [params, tab, today]);

  const { data: years } = useAcademicYears();
  const yearId = pickDefaultYear(years)?.id;
  const { data: classes } = useSchoolClasses({ academicYearId: isTeacher ? undefined : yearId });
  const { data: subjects } = useSchoolSubjects();
  const { data: teachers } = useTeachers({ pageSize: 200 });

  const { data: rows, isLoading } = useLessonJournal({
    from: range.from,
    to: range.to,
    classId: classId || undefined,
    subjectId: subjectId || undefined,
    teacherId: teacherId || undefined,
    state,
  });

  const [opening, setOpening] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  /**
   * Opening a planned lesson writes it; opening a stored one just goes there.
   */
  const open = async (row: LessonSessionDto) => {
    if (row.id) {
      navigate(`/school/lesson/${row.id}`);
      return;
    }
    if (!row.lessonId) return;
    setOpening(`${row.lessonId}|${row.date}`);
    setError(null);
    try {
      const created = await schoolApi.openSession({ lessonId: row.lessonId, date: row.date });
      navigate(`/school/lesson/${created.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.school.session.saveFailed);
    } finally {
      setOpening(null);
    }
  };

  const tabs: { key: Tab; label: string }[] = [
    { key: 'today', label: t.school.journal.today },
    { key: 'previous', label: t.school.journal.previous },
    { key: 'future', label: t.school.journal.future },
  ];

  return (
    <div>
      <PageHeader title={t.school.journal.title} subtitle={t.school.journal.subtitle} />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
          {tabs.map((x) => (
            <button
              key={x.key}
              type="button"
              onClick={() => setParam({ tab: x.key, from: '', to: '' })}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                tab === x.key && !params.get('from')
                  ? 'bg-sky-50 text-sky-700'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {x.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <Input
            type="date"
            aria-label={t.school.journal.from}
            value={range.from}
            onChange={(e) => setParam({ from: e.target.value, to: params.get('to') || range.to })}
            className="w-40"
          />
          <span className="text-slate-400">–</span>
          <Input
            type="date"
            aria-label={t.school.journal.to}
            value={range.to}
            onChange={(e) => setParam({ to: e.target.value, from: params.get('from') || range.from })}
            className="w-40"
          />
        </div>
      </div>

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {!isTeacher && (
          <Select value={classId} onChange={(e) => setParam({ classId: e.target.value })}>
            <option value="">{t.school.journal.allClasses}</option>
            {(classes ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        )}
        <Select value={subjectId} onChange={(e) => setParam({ subjectId: e.target.value })}>
          <option value="">{t.school.journal.allSubjects}</option>
          {(subjects ?? []).map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
        {!isTeacher && (
          <Select value={teacherId} onChange={(e) => setParam({ teacherId: e.target.value })}>
            <option value="">{t.school.journal.allTeachers}</option>
            {(teachers?.items ?? []).map((x) => (
              <option key={x.id} value={x.id}>
                {x.firstName} {x.lastName}
              </option>
            ))}
          </Select>
        )}
        <Select value={state} onChange={(e) => setParam({ state: e.target.value })}>
          <option value="all">{t.school.journal.allLessons}</option>
          <option value="pending">{t.school.journal.pending}</option>
          <option value="done">{t.school.journal.done}</option>
        </Select>
      </div>

      {error && <p className="mb-3 text-sm text-rose-600">{error}</p>}

      {isLoading ? (
        <Spinner />
      ) : (rows ?? []).length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <EmptyState
            icon={<CalendarDays size={32} />}
            title={t.school.journal.empty}
            description={t.school.journal.emptyBody}
          />
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[46rem] phone-cards" style={phoneCardLabels([t.school.schedule.day, t.school.journal.lesson, t.school.common.class, t.school.common.subject, t.school.common.teacher, t.school.journal.attendanceShort, t.school.journal.gradesShort, null])}>
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-5 py-3">{t.school.schedule.day}</th>
                  <th className="px-3 py-3">{t.school.journal.lesson}</th>
                  <th className="px-3 py-3">{t.school.common.class}</th>
                  <th className="px-3 py-3">{t.school.common.subject}</th>
                  <th className="px-3 py-3">{t.school.common.teacher}</th>
                  <th className="px-3 py-3">{t.school.journal.attendanceShort}</th>
                  <th className="px-3 py-3">{t.school.journal.gradesShort}</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(rows ?? []).map((row) => (
                  <tr key={`${row.id ?? row.lessonId}|${row.date}`} className="transition hover:bg-slate-50/50">
                    <td className="whitespace-nowrap px-5 py-3 text-sm text-slate-600">{formatDate(row.date)}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-sm text-slate-500">
                      {row.lessonNumber ?? '—'}
                      {row.startTime ? <span className="ml-1 text-xs text-slate-400">{row.startTime}</span> : null}
                    </td>
                    <td className="px-3 py-3 font-medium text-slate-900">{row.className}</td>
                    <td className="px-3 py-3 text-sm text-slate-700">
                      {row.subjectName}
                      {row.lessonTypeId && (
                        <span className="ml-2 rounded-md bg-slate-100 px-1.5 py-0.5 text-xs text-slate-500">
                          {lessonTypeLabel(t, row)}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-sm text-slate-500">{row.teacherName ?? '—'}</td>
                    <td className="px-3 py-3">
                      <ProgressCell
                        done={row.attendanceDone}
                        label={
                          row.attendanceDone
                            ? t.school.attendance.of(
                                row.presentCount + row.lateCount + row.excusedCount + row.absentCount,
                                row.studentCount,
                              )
                            : t.school.journal.notYet
                        }
                      />
                    </td>
                    <td className="px-3 py-3">
                      <ProgressCell
                        done={row.gradesDone}
                        label={
                          row.gradeCount > 0
                            ? t.school.grades.marksCount(row.gradeCount)
                            : t.school.journal.notYet
                        }
                      />
                    </td>
                    <td data-phone="actions" className="px-5 py-3 text-right">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={row.date > today || opening === `${row.lessonId}|${row.date}`}
                        onClick={() => open(row)}
                      >
                        {t.school.journal.open}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

/** Green when finished, plain when not — the two flags read at a glance. */
function ProgressCell({ done, label }: { done: boolean; label: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm ${done ? 'text-emerald-600' : 'text-slate-400'}`}>
      {done ? <CheckCircle2 size={15} /> : <Circle size={15} />}
      {label}
    </span>
  );
}

/** The teacher's home page shows the same rows for today, without the filters. */
export function TodaysLessons({ rows }: { rows: LessonSessionDto[] }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [opening, setOpening] = useState<string | null>(null);

  const open = async (row: LessonSessionDto) => {
    if (row.id) {
      navigate(`/school/lesson/${row.id}`);
      return;
    }
    if (!row.lessonId) return;
    setOpening(row.lessonId);
    try {
      const created = await schoolApi.openSession({ lessonId: row.lessonId, date: row.date });
      navigate(`/school/lesson/${created.id}`);
    } finally {
      setOpening(null);
    }
  };

  if (rows.length === 0) {
    return <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-400 shadow-sm">
      {t.school.journal.noLessonsToday}
    </p>;
  }

  return (
    <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {rows.map((row) => (
        <div key={`${row.id ?? row.lessonId}`} className="flex flex-wrap items-center gap-3 px-5 py-3">
          <span className="w-10 shrink-0 text-sm font-semibold text-slate-400">{row.lessonNumber ?? '—'}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium text-slate-900">
              {row.subjectName} · {row.className}
            </p>
            <p className="text-xs text-slate-400">
              {row.startTime && row.endTime ? `${row.startTime}–${row.endTime}` : ''}
              {row.room ? ` · ${row.room}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <ProgressCell done={row.attendanceDone} label={t.school.journal.attendanceShort} />
            <ProgressCell done={row.gradesDone} label={t.school.journal.gradesShort} />
          </div>
          <Button size="sm" variant="secondary" disabled={opening === row.lessonId} onClick={() => open(row)}>
            <ClipboardList size={15} /> {t.school.journal.open}
          </Button>
        </div>
      ))}
    </div>
  );
}
