import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, CalendarCheck, GraduationCap, Printer, UserCheck, Users } from 'lucide-react';
import { Button, EmptyState, Input, PageHeader, Select, Spinner } from '@/components/ui';
import { useI18n } from '@/i18n';
import { GRADE_VALUES, addDays, gradeTone, periodLabel, studentNumber, todayIso } from '@/lib/school';
import { phoneCardLabels } from '@/lib/phoneCards';
import { usePrint } from '@/lib/print';
import {
  pickDefaultYear,
  useAcademicYears,
  useAttendanceReport,
  useGradeReport,
  useSchoolClasses,
  useSchoolMonitoring,
} from '@/queries/school';

type Tab = 'today' | 'attendance' | 'grades';

/**
 * What an administrator checks: whether today's registers were taken, how
 * attendance looks over a stretch of days, and how a class's marks fall.
 *
 * Nothing here is stored. Every number is read back from the registers and
 * marks teachers entered, so a correction made this afternoon is visible in
 * the report immediately.
 */
export function SchoolMonitoring() {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) ?? 'today';
  const setParam = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true });
  };

  const tabs: { key: Tab; label: string }[] = [
    { key: 'today', label: t.school.monitoring.title },
    { key: 'attendance', label: t.school.reports.tabs.attendance },
    { key: 'grades', label: t.school.reports.tabs.grades },
  ];

  return (
    <div>
      <PageHeader
        title={tab === 'today' ? t.school.monitoring.title : t.school.reports.title}
        subtitle={tab === 'today' ? t.school.monitoring.subtitle : t.school.reports.subtitle}
      />

      <div className="mb-4 flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm" data-print-hide>
        {tabs.map((x) => (
          <button
            key={x.key}
            type="button"
            onClick={() => setParam({ tab: x.key })}
            className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
              tab === x.key ? 'bg-sky-50 text-sky-700' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {x.label}
          </button>
        ))}
      </div>

      {tab === 'today' && <TodayPanel />}
      {tab === 'attendance' && <AttendancePanel />}
      {tab === 'grades' && <GradesPanel />}
    </div>
  );
}

function TodayPanel() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [date, setDate] = useState(todayIso());
  const { data, isLoading } = useSchoolMonitoring(date);

  if (isLoading && !data) return <Spinner />;

  const stats = [
    { label: t.school.monitoring.lessons, value: data?.lessons ?? 0, icon: <CalendarCheck size={20} />, tone: 'bg-sky-50 text-sky-600' },
    {
      label: t.school.monitoring.attendanceDone,
      value: `${data?.attendanceDone ?? 0}/${data?.lessons ?? 0}`,
      icon: <UserCheck size={20} />,
      tone: 'bg-emerald-50 text-emerald-600',
    },
    {
      label: t.school.monitoring.gradesDone,
      value: `${data?.gradesDone ?? 0}/${data?.lessons ?? 0}`,
      icon: <GraduationCap size={20} />,
      tone: 'bg-indigo-50 text-indigo-600',
    },
    { label: t.school.monitoring.absentToday, value: data?.absent ?? 0, icon: <Users size={20} />, tone: 'bg-rose-50 text-rose-600' },
    { label: t.school.monitoring.lateToday, value: data?.late ?? 0, icon: <Users size={20} />, tone: 'bg-amber-50 text-amber-600' },
  ];

  return (
    <div className="space-y-5">
      <div className="max-w-xs">
        <Input type="date" label={t.school.monitoring.date} value={date} onChange={(e) => setDate(e.target.value)} />
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {stats.map((s) => (
          <div key={s.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${s.tone}`}>{s.icon}</div>
            <p className="mt-3 text-xl font-bold text-slate-900">{s.value}</p>
            <p className="mt-0.5 text-xs text-slate-500">{s.label}</p>
          </div>
        ))}
      </div>

      {(data?.lessons ?? 0) === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <EmptyState icon={<CalendarCheck size={32} />} title={t.school.monitoring.title} description={t.school.monitoring.none} />
        </div>
      ) : (
        <>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-700">
              <AlertTriangle size={16} className="text-amber-500" />
              {t.school.monitoring.missing}
            </h3>
            {(data?.missing ?? []).length === 0 ? (
              <p className="text-sm text-emerald-600">{t.school.monitoring.allDone}</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {(data?.missing ?? []).map((row) => (
                  <div key={`${row.id ?? row.lessonId}`} className="flex flex-wrap items-center gap-3 py-2">
                    <span className="w-8 text-sm font-semibold text-slate-400">{row.lessonNumber ?? '—'}</span>
                    <p className="min-w-0 flex-1 truncate text-sm text-slate-800">
                      {row.className} · {row.subjectName}
                      <span className="ml-2 text-slate-400">{row.teacherName ?? '—'}</span>
                    </p>
                    {row.id && (
                      <Button size="sm" variant="secondary" onClick={() => navigate(`/school/lesson/${row.id}`)}>
                        {t.school.journal.open}
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <MonitoringTable title={t.school.monitoring.byClass} rows={data?.classes ?? []} />
            <MonitoringTable title={t.school.monitoring.byTeacher} rows={data?.teachers ?? []} />
          </div>
        </>
      )}
    </div>
  );
}

function MonitoringTable({
  title,
  rows,
}: {
  title: string;
  rows: { id: string; name: string; lessons: number; attendanceDone: number; gradesDone: number; absent: number; late: number }[];
}) {
  const { t } = useI18n();
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 bg-slate-50/60 px-5 py-3">
        <h3 className="text-sm font-semibold text-slate-700">{title}</h3>
      </div>
      {rows.length === 0 ? (
        <p className="px-5 py-4 text-sm text-slate-400">{t.school.monitoring.none}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[26rem] phone-cards" style={phoneCardLabels([t.school.monitoring.name, t.school.monitoring.lessons, t.school.journal.attendanceShort, t.school.journal.gradesShort, t.school.monitoring.absentToday])}>
            <thead>
              <tr className="border-b border-slate-100 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="px-5 py-2.5">{t.school.monitoring.name}</th>
                <th className="px-2 py-2.5 text-center">{t.school.monitoring.lessons}</th>
                <th className="px-2 py-2.5 text-center">{t.school.journal.attendanceShort}</th>
                <th className="px-2 py-2.5 text-center">{t.school.journal.gradesShort}</th>
                <th className="px-2 py-2.5 text-center">{t.school.monitoring.absentToday}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row) => (
                <tr key={row.id}>
                  <td data-phone="title" className="px-5 py-2.5 text-sm font-medium text-slate-800">{row.name}</td>
                  <td className="px-2 py-2.5 text-center text-sm text-slate-600">{row.lessons}</td>
                  <td
                    className={`px-2 py-2.5 text-center text-sm font-medium ${
                      row.attendanceDone === row.lessons ? 'text-emerald-600' : 'text-amber-600'
                    }`}
                  >
                    {row.attendanceDone}/{row.lessons}
                  </td>
                  <td className="px-2 py-2.5 text-center text-sm text-slate-600">
                    {row.gradesDone}/{row.lessons}
                  </td>
                  <td className="px-2 py-2.5 text-center text-sm text-slate-600">
                    {row.absent}
                    {row.late > 0 && <span className="ml-1 text-xs text-amber-600">+{row.late}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Class attendance over a range, with each student's own denominator. */
function AttendancePanel() {
  const { t } = useI18n();
  const print = usePrint();
  const { data: years } = useAcademicYears();
  const yearId = pickDefaultYear(years)?.id;
  const { data: classes } = useSchoolClasses({ academicYearId: yearId });
  const [classId, setClassId] = useState('');
  const [from, setFrom] = useState(addDays(todayIso(), -29));
  const [to, setTo] = useState(todayIso());

  useEffect(() => {
    if (!classId && classes && classes.length > 0) setClassId(classes[0].id);
  }, [classes, classId]);

  const { data, isLoading } = useAttendanceReport({ classId: classId || undefined, from, to });

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3" data-print-hide>
        <Select label={t.school.common.class} value={classId} onChange={(e) => setClassId(e.target.value)}>
          {(classes ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
        <Input type="date" label={t.school.reports.from} value={from} onChange={(e) => setFrom(e.target.value)} />
        <Input type="date" label={t.school.reports.to} value={to} onChange={(e) => setTo(e.target.value)} />
      </div>

      {!classId ? (
        <p className="text-sm text-slate-500">{t.school.reports.chooseClass}</p>
      ) : isLoading && !data ? (
        <Spinner />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/60 px-5 py-3">
            <div>
              <p className="text-sm font-semibold text-slate-900">{data?.className}</p>
              <p className="text-xs text-slate-500">{t.school.reports.sessions(data?.sessions ?? 0)}</p>
            </div>
            <Button size="sm" variant="secondary" onClick={print} data-print-hide>
              <Printer size={15} /> {t.school.reports.print}
            </Button>
          </div>
          {(data?.rows ?? []).length === 0 ? (
            <p className="px-5 py-4 text-sm text-slate-400">{t.school.reports.noData}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[42rem]">
                <thead>
                  <tr className="border-b border-slate-100 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-5 py-2.5">{t.school.reports.student}</th>
                    <th className="px-2 py-2.5 text-center">{t.school.reports.total}</th>
                    <th className="px-2 py-2.5 text-center">{t.school.attendance.statuses.present}</th>
                    <th className="px-2 py-2.5 text-center">{t.school.attendance.statuses.late}</th>
                    <th className="px-2 py-2.5 text-center">{t.school.attendance.statuses.excused}</th>
                    <th className="px-2 py-2.5 text-center">{t.school.attendance.statuses.absent}</th>
                    <th className="px-4 py-2.5 text-right">{t.school.attendance.percent}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(data?.rows ?? []).map((row) => (
                    <tr key={row.studentId}>
                      <td className="px-5 py-2.5">
                        <p className="text-sm font-medium text-slate-800">{row.fullName}</p>
                        <p className="text-xs text-slate-400">{studentNumber(row.studentNumber)}</p>
                      </td>
                      <td className="px-2 py-2.5 text-center text-sm text-slate-600">{row.total}</td>
                      <td className="px-2 py-2.5 text-center text-sm text-emerald-600">{row.present}</td>
                      <td className="px-2 py-2.5 text-center text-sm text-amber-600">{row.late}</td>
                      <td className="px-2 py-2.5 text-center text-sm text-sky-600">{row.excused}</td>
                      <td className="px-2 py-2.5 text-center text-sm text-rose-600">{row.absent}</td>
                      <td
                        className={`px-4 py-2.5 text-right text-sm font-semibold ${
                          row.attendancePercent >= 90
                            ? 'text-emerald-600'
                            : row.attendancePercent >= 75
                              ? 'text-amber-600'
                              : 'text-rose-600'
                        }`}
                      >
                        {row.total === 0 ? '—' : `${row.attendancePercent}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** How a class's marks fall in one grading period, subject by subject. */
function GradesPanel() {
  const { t } = useI18n();
  const { data: years } = useAcademicYears();
  const year = pickDefaultYear(years);
  const { data: classes } = useSchoolClasses({ academicYearId: year?.id });
  const [classId, setClassId] = useState('');
  const [periodId, setPeriodId] = useState('');

  useEffect(() => {
    if (!classId && classes && classes.length > 0) setClassId(classes[0].id);
  }, [classes, classId]);
  useEffect(() => {
    if (!periodId && year && year.periods.length > 0) setPeriodId(year.periods[0].id);
  }, [year, periodId]);

  const { data, isLoading } = useGradeReport({ classId: classId || undefined, gradingPeriodId: periodId || undefined });

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2" data-print-hide>
        <Select label={t.school.common.class} value={classId} onChange={(e) => setClassId(e.target.value)}>
          {(classes ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
        <Select label={t.school.common.period} value={periodId} onChange={(e) => setPeriodId(e.target.value)}>
          {(year?.periods ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {periodLabel(t, p)}
            </option>
          ))}
        </Select>
      </div>

      {!classId || !periodId ? (
        <p className="text-sm text-slate-500">{t.school.reports.chooseClass}</p>
      ) : isLoading && !data ? (
        <Spinner />
      ) : (data?.rows ?? []).length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <EmptyState icon={<GraduationCap size={32} />} title={t.school.reports.tabs.grades} description={t.school.reports.noData} />
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[44rem]">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-5 py-3">{t.school.common.subject}</th>
                  <th className="px-3 py-3">{t.school.common.teacher}</th>
                  <th className="px-3 py-3 text-center">{t.school.reports.distribution}</th>
                  <th className="px-3 py-3 text-center">{t.school.reports.marks}</th>
                  <th className="px-3 py-3 text-center">{t.school.reports.average}</th>
                  <th className="px-5 py-3 text-right">{t.school.reports.passRate}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.rows ?? []).map((row) => (
                  <tr key={row.subjectId}>
                    <td className="px-5 py-3 text-sm font-medium text-slate-800">{row.subjectName}</td>
                    <td className="px-3 py-3 text-sm text-slate-500">{row.teacherName ?? '—'}</td>
                    <td className="px-3 py-3">
                      <div className="flex justify-center gap-1">
                        {GRADE_VALUES.map((value) => (
                          <span
                            key={value}
                            title={String(value)}
                            className={`inline-flex h-7 min-w-7 items-center justify-center rounded-lg px-1.5 text-xs font-semibold ring-1 ring-inset ${
                              row.counts[String(value)] ? gradeTone(value) : 'bg-slate-50 text-slate-300 ring-slate-200'
                            }`}
                          >
                            {row.counts[String(value)] ?? 0}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-center text-sm text-slate-600">{row.marks}</td>
                    <td className="px-3 py-3 text-center text-sm font-semibold text-slate-800">
                      {row.average ?? '—'}
                    </td>
                    <td className="px-5 py-3 text-right text-sm text-slate-600">
                      {row.passRate === null ? '—' : `${row.passRate}%`}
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
