import { Fragment, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, BookOpen, CalendarRange, ChevronDown, ChevronRight, HandCoins, Pencil, Scale, Wallet } from 'lucide-react';
import { ApiError } from '@/api/http';
import { Badge, Button, EmptyState, Spinner } from '@/components/ui';
import { GroupStateBadge } from '@/components/GroupStateBadge';
import { PayParts } from '@/components/salaries/Adjustments';
import { AdjustmentsTab } from '@/components/salaries/AdjustmentsTab';
import { SalaryBreakdown, SalaryStatusBadge, SalaryTerms, SetTariffModal } from '@/components/salaries/SalaryParts';
import { useI18n } from '@/i18n';
import { labelOf } from '@/i18n/text';
import { useAuth } from '@/lib/auth';
import { formatCurrency, formatDate, formatMonth } from '@/lib/format';
import { useCan } from '@/lib/permissions';
import { useTeacherDetail } from '@/queries/hooks';
import { useTeacherSalary, useTeacherSalaryMonths, useTeacherTeaching } from '@/queries/salaries';
import type { Teacher } from '@/types/database';
import { phoneCardLabels } from '@/lib/phoneCards';

type Tab = 'teaching' | 'salary' | 'adjustments' | 'months';

/**
 * A teacher's page, opened from the Teachers list. Both kinds of organization
 * see the details and what the teacher teaches; a course centre's people with
 * the Salaries menu also see the tariff, the KPI and penalties, and the salary
 * months, which reuse the Salaries page's breakdown rather than drawing a
 * second one. A teacher account never sees the KPI and penalties, its own
 * included, whatever its role opens (the owner's decision of 2026-12-12).
 */
export function TeacherDetail({ teacherId, onBack, onEdit }: { teacherId: string; onBack: () => void; onEdit: (t: Teacher) => void }) {
  const { t } = useI18n();
  const can = useCan();
  const { organization, user } = useAuth();
  const isCentre = organization?.type === 'course_center';
  const showSalary = isCentre && can('salaries.view');
  const showAdjustments = showSalary && user?.role !== 'teacher';
  const { data: teacher, isLoading, error } = useTeacherDetail(teacherId);
  const { data: teaching } = useTeacherTeaching(teacherId);
  const [tab, setTab] = useState<Tab>('teaching');

  const back = (
    <button onClick={onBack} className="mb-4 flex items-center gap-2 text-sm text-slate-500 transition hover:text-slate-900">
      <ArrowLeft size={16} /> {t.teachers.detail.back}
    </button>
  );

  if (isLoading) return <Spinner />;
  if (error || !teacher) {
    return (
      <div>
        {back}
        <EmptyState
          icon={<BookOpen size={32} />}
          title={t.teachers.detail.notFound}
          description={error instanceof ApiError ? error.message : ''}
        />
      </div>
    );
  }

  const name = `${teacher.firstName} ${teacher.lastName}`.trim();
  // Work dates are a centre's: a school never sees them (its form does not ask).
  // The header says the latest period, once; earlier ones (newest first) are listed below it.
  const workLine =
    !isCentre || !teacher.startedOn
      ? null
      : teacher.status === 'active'
        ? t.teachers.detail.since(formatDate(teacher.startedOn))
        : teacher.leftOn
          ? t.teachers.detail.worked(formatDate(teacher.startedOn), formatDate(teacher.leftOn))
          : null;
  const earlierPeriods = isCentre ? (teaching?.workPeriods ?? []).slice(1) : [];
  const tabs: { key: Tab; label: string; icon: ReactNode }[] = [
    { key: 'teaching', label: t.teachers.detail.tabs.teaching, icon: <BookOpen size={16} /> },
    ...(showSalary
      ? [
          { key: 'salary' as const, label: t.teachers.detail.tabs.salary, icon: <Wallet size={16} /> },
          ...(showAdjustments
            ? [{ key: 'adjustments' as const, label: t.teachers.detail.tabs.adjustments, icon: <Scale size={16} /> }]
            : []),
          { key: 'months' as const, label: t.teachers.detail.tabs.months, icon: <CalendarRange size={16} /> },
        ]
      : []),
  ];

  return (
    <div>
      {back}

      <div className="mb-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-100 text-xl font-bold text-emerald-700">
              {teacher.firstName[0]}{teacher.lastName[0]}
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">{name}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <Badge status={teacher.status} />
                {workLine && <span className="text-sm text-slate-400">{workLine}</span>}
              </div>
            </div>
          </div>
          {can('teachers.update') && (
            <Button variant="secondary" onClick={() => onEdit(teacher)}>
              <Pencil size={16} /> {t.common.edit}
            </Button>
          )}
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <InfoItem label={t.common.phone} value={teacher.phone} />
          <InfoItem label={t.common.email} value={teacher.email} />
          <InfoItem label={t.common.subjects} value={teacher.subjects.length > 0 ? teacher.subjects.join(', ') : null} />
          {teacher.notes && <InfoItem label={t.common.notes} value={teacher.notes} />}
          {/* Whether the attendance reminders reach their Telegram (a centre's, #15). */}
          {isCentre && teaching?.telegram && (
            <InfoItem
              label={t.teachers.detail.telegram}
              value={
                teaching.telegram.linked
                  ? t.teachers.detail.telegramLinked(
                      teaching.telegram.username ? `@${teaching.telegram.username}` : (teaching.telegram.name ?? 'Telegram'),
                    )
                  : teaching.telegram.hasAccount
                    ? t.teachers.detail.telegramNotLinked
                    : t.teachers.detail.telegramNoAccount
              }
            />
          )}
        </div>

        {earlierPeriods.length > 0 && (
          <div className="mt-4 border-t border-slate-100 pt-4">
            <p className="text-xs font-medium text-slate-400">{t.teachers.detail.earlierPeriods}</p>
            <ul className="mt-1 space-y-0.5 text-sm text-slate-600">
              {earlierPeriods.map((p) => (
                <li key={p.startedOn}>
                  {p.endedOn
                    ? t.teachers.detail.period(formatDate(p.startedOn), formatDate(p.endedOn))
                    : t.teachers.detail.periodOpen(formatDate(p.startedOn))}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {tabs.length > 1 && (
        <div className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200">
          {tabs.map((item) => (
            <button
              key={item.key}
              onClick={() => setTab(item.key)}
              className={`flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition ${
                tab === item.key ? 'border-sky-600 text-sky-700' : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      )}

      {tab === 'teaching' && <TeachingTab teacherId={teacherId} isSchool={!isCentre} />}
      {tab === 'salary' && showSalary && <SalaryTab teacherId={teacherId} teacherName={name} />}
      {tab === 'adjustments' && showAdjustments && <AdjustmentsTab teacherId={teacherId} teacherName={name} />}
      {tab === 'months' && showSalary && <MonthsTab teacherId={teacherId} teacherName={name} />}
    </div>
  );
}

function TeachingTab({ teacherId, isSchool }: { teacherId: string; isSchool: boolean }) {
  const { t } = useI18n();
  const { data, isLoading } = useTeacherTeaching(teacherId);
  if (isLoading || !data) return <Spinner />;
  return (
    <div className="space-y-6">
      <section>
        <h3 className="mb-2 text-sm font-semibold text-slate-900">{t.teachers.detail.groups}</h3>
        {data.groups.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <EmptyState icon={<BookOpen size={32} />} title={t.teachers.detail.noGroups} description="" />
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full phone-cards" style={phoneCardLabels([t.common.group, t.common.subject, t.teachers.detail.role, t.common.status])}>
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-6 py-3">{t.common.group}</th>
                  <th className="px-6 py-3">{t.common.subject}</th>
                  <th className="px-6 py-3">{t.teachers.detail.role}</th>
                  <th className="px-6 py-3">{t.common.status}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.groups.map((g) => (
                  <tr key={g.id} className="transition hover:bg-slate-50/50">
                    <td data-phone="title" className="px-6 py-3">
                      <Link to={`/groups/${g.id}`} className="font-medium text-sky-700 hover:underline">{g.name}</Link>
                    </td>
                    <td className="px-6 py-3 text-sm text-slate-600">{g.subject ?? '—'}</td>
                    <td className="px-6 py-3">
                      <div className="flex flex-wrap gap-1">
                        {g.isMain && <Chip>{t.teachers.detail.mainTeacher}</Chip>}
                        {g.onSchedule && <Chip>{t.teachers.detail.onSchedule}</Chip>}
                      </div>
                    </td>
                    <td className="px-6 py-3"><GroupStateBadge course={g} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {isSchool && (
        <section>
          <h3 className="mb-2 text-sm font-semibold text-slate-900">{t.teachers.detail.classSubjects}</h3>
          {data.classSubjects.length === 0 ? (
            <p className="text-sm text-slate-500">{t.teachers.detail.noClassSubjects}</p>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full">
                <tbody className="divide-y divide-slate-100">
                  {data.classSubjects.map((c) => (
                    <tr key={`${c.classId}|${c.subjectName}`}>
                      <td className="px-6 py-3">
                        <Link to={`/school/classes/${c.classId}`} className="font-medium text-sky-700 hover:underline">{c.className}</Link>
                      </td>
                      <td className="px-6 py-3 text-sm text-slate-700">{c.subjectName}</td>
                      <td className="px-6 py-3 text-sm text-slate-400">{c.academicYearName}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

/** The tariff now, since when, every change, and Change for whoever manages tariffs. */
function SalaryTab({ teacherId, teacherName }: { teacherId: string; teacherName: string }) {
  const { t } = useI18n();
  const can = useCan();
  const { data, isLoading, error } = useTeacherSalary(teacherId);
  const [changing, setChanging] = useState(false);
  if (isLoading) return <Spinner />;
  if (error || !data) return <p className="text-sm text-rose-600">{error instanceof ApiError ? error.message : t.salaries.saveFailed}</p>;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-slate-400">{t.teachers.detail.currentTariff}</p>
            {data.current ? (
              <div className="mt-1">
                <SalaryTerms row={{ salaryType: data.current.salaryType, tariffName: data.current.tariffName, rate: data.current.amount }} />
                <p className="mt-0.5 text-xs text-slate-400">{t.teachers.detail.sinceMonth(formatMonth(data.current.fromMonth))}</p>
              </div>
            ) : (
              <p className="mt-1 text-sm text-slate-500">{t.teachers.detail.noTariff}</p>
            )}
          </div>
          {can('salaries.tariffs') && (
            <Button size="sm" variant="secondary" onClick={() => setChanging(true)}>
              <Pencil size={14} /> {t.teachers.detail.change}
            </Button>
          )}
        </div>
      </div>

      {data.history.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="mb-2 text-xs font-medium text-slate-400">{t.teachers.detail.history}</p>
          <ul className="space-y-1.5 text-sm">
            {data.history.map((h) => (
              <li key={h.fromMonth} className="flex flex-wrap gap-x-3">
                <span className="w-32 shrink-0 text-slate-500">{formatMonth(h.fromMonth)}</span>
                <span className="text-slate-800">
                  {h.salaryType ? `${labelOf(t.salaries.types, h.salaryType)} · ${h.tariffName}` : t.salaries.noneOption}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <SetTariffModal open={changing} onClose={() => setChanging(false)} teacherId={teacherId} teacherName={teacherName} />
    </div>
  );
}

/** Every month from the first tariff, payout, KPI or penalty to now; opening one shows the Salaries page's breakdown. */
function MonthsTab({ teacherId, teacherName }: { teacherId: string; teacherName: string }) {
  const { t } = useI18n();
  const { data, isLoading, error } = useTeacherSalaryMonths(teacherId);
  const [open, setOpen] = useState<string | null>(null);
  if (isLoading) return <Spinner />;
  if (error || !data) return <p className="text-sm text-rose-600">{error instanceof ApiError ? error.message : t.salaries.saveFailed}</p>;
  if (data.months.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <EmptyState icon={<HandCoins size={32} />} title={t.teachers.detail.tabs.months} description={t.teachers.detail.noMonths} />
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
      <table className="w-full phone-cards" style={phoneCardLabels([t.common.month, t.salaries.columns.total, t.salaries.columns.paid, t.salaries.columns.owed, t.salaries.columns.status, null])}>
        <thead>
          <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
            <th className="px-4 py-3">{t.common.month}</th>
            <th className="px-4 py-3 text-right">{t.salaries.columns.total}</th>
            <th className="px-4 py-3 text-right">{t.salaries.columns.paid}</th>
            <th className="px-4 py-3 text-right">{t.salaries.columns.owed}</th>
            <th className="px-4 py-3">{t.salaries.columns.status}</th>
            <th className="px-4 py-3"></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {data.months.map((m) => {
            const isOpen = open === m.month;
            return (
              <Fragment key={m.month}>
                <tr className="cursor-pointer transition hover:bg-slate-50/50" onClick={() => setOpen(isOpen ? null : m.month)}>
                  <td data-phone="title" className="px-4 py-3 text-sm font-medium text-slate-900">
                    {formatMonth(m.month)}
                    {m.running && <span className="ml-2 rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700">{t.salaries.running}</span>}
                  </td>
                  <td className="px-4 py-3 text-right text-sm text-slate-900">
                    {m.total === null ? '—' : formatCurrency(m.total)}
                    <PayParts row={m} />
                  </td>
                  <td className="px-4 py-3 text-right text-sm text-emerald-700">{formatCurrency(m.paid)}</td>
                  <td className="px-4 py-3 text-right text-sm text-rose-700">{formatCurrency(m.owed)}</td>
                  <td className="px-4 py-3"><SalaryStatusBadge status={m.status} /></td>
                  <td data-phone="actions" className="px-4 py-3 text-right text-slate-400">{isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</td>
                </tr>
                {isOpen && (
                  <tr className="bg-slate-50/60">
                    <td colSpan={6} className="px-4 py-4">
                      <SalaryBreakdown teacherId={teacherId} teacherName={teacherName} month={m.month} />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Chip({ children }: { children: ReactNode }) {
  return <span className="inline-flex items-center rounded-md bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700">{children}</span>;
}

function InfoItem({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <p className="text-xs font-medium text-slate-400">{label}</p>
      <p className="mt-0.5 text-sm text-slate-700">{value || '—'}</p>
    </div>
  );
}
