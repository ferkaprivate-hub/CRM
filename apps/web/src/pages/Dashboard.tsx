import { useState } from 'react';
import { formatCurrency, formatMonth } from '@/lib/format';
import { PageHeader, Spinner, Badge } from '@/components/ui';
import { Users, BookOpen, Wallet, TrendingUp, AlertCircle, GraduationCap, Building2 } from 'lucide-react';
import { useAllOffices, useDashboard, usePayments } from '@/queries/hooks';
import { useI18n } from '@/i18n';

export function Dashboard() {
  const { t } = useI18n();
  const [officeFilter, setOfficeFilter] = useState<string>('all');

  // One aggregate query. The old version pulled six whole tables into the
  // browser and reduced them here, so its cost grew with the organization;
  // these are COUNT and SUM queries whose cost barely moves.
  const { data: summary, isLoading: loading } = useDashboard(
    officeFilter === 'all' ? undefined : officeFilter,
  );
  const { data: offices = [] } = useAllOffices();

  // Just the five rows each preview shows, rather than every payment in the
  // organization filtered down in the browser, and only the chosen branch's.
  // The overdue months come with the summary, worked out as Debtors does.
  const { data: pendingData } = usePayments({
    status: 'pending',
    pageSize: 5,
    officeId: officeFilter === 'all' ? undefined : officeFilter,
  });
  const pendingPayments = pendingData?.items ?? [];

  if (loading || !summary) return <Spinner />;

  const currentMonthKey = summary.monthKey;
  // Every student's fee this month, whether or not a payment is recorded yet.
  const totalExpected = summary.finance.expectedThisMonth;
  const totalCollected = summary.finance.collectedThisMonth;
  const totalExpenses = summary.finance.expensesThisMonth;
  const netIncome = summary.finance.netThisMonth;

  const stats = [
    { label: t.dashboard.activeStudents, value: summary.students.active.toString(), icon: <Users size={22} />, color: 'bg-sky-50 text-sky-600' },
    { label: t.dashboard.activeGroups, value: summary.courses.active.toString(), icon: <BookOpen size={22} />, color: 'bg-teal-50 text-teal-600' },
    { label: t.dashboard.activeEnrollments, value: summary.enrollments.active.toString(), icon: <GraduationCap size={22} />, color: 'bg-indigo-50 text-indigo-600' },
    { label: t.dashboard.collectedIn(formatMonth(currentMonthKey)), value: formatCurrency(totalCollected), icon: <Wallet size={22} />, color: 'bg-emerald-50 text-emerald-600' },
  ];

  const selectedOffice = offices.find((o) => o.id === officeFilter);

  return (
    <div>
      <PageHeader title={t.dashboard.title} subtitle={selectedOffice ? t.dashboard.officeSubtitle(selectedOffice.name) : t.dashboard.subtitle} />

      {/* Office filter */}
      <div className="mb-6 flex items-center gap-2">
        <Building2 size={18} className="text-slate-400" />
        <select value={officeFilter} onChange={(e) => setOfficeFilter(e.target.value)} className="max-w-[16rem] truncate rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500">
          <option value="all">{t.common.allOffices}</option>
          {offices.map((o) => (
            <option key={o.id} value={o.id}>{o.name}</option>
          ))}
        </select>
      </div>

      {/* Stat cards: two a row on a phone, a little smaller there. */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.label} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex items-center justify-between">
              <div className={`flex h-10 w-10 items-center justify-center rounded-xl sm:h-11 sm:w-11 ${stat.color}`}>{stat.icon}</div>
            </div>
            <p className="mt-3 break-words text-lg font-bold text-slate-900 sm:mt-4 sm:text-2xl">{stat.value}</p>
            <p className="mt-1 text-xs text-slate-500 sm:text-sm">{stat.label}</p>
          </div>
        ))}
      </div>

      {/* Finance summary */}
      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-slate-500">
            <TrendingUp size={18} className="text-emerald-600" />
            <span className="text-sm font-medium">{t.dashboard.expectedRevenue}</span>
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900">{formatCurrency(totalExpected)}</p>
          <p className="mt-1 text-sm text-slate-500">{formatMonth(currentMonthKey)}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-slate-500">
            <Wallet size={18} className="text-sky-600" />
            <span className="text-sm font-medium">{t.dashboard.collected}</span>
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900">{formatCurrency(totalCollected)}</p>
          <p className="mt-1 text-sm text-slate-500">{t.dashboard.ofExpected(totalExpected > 0 ? Math.round((totalCollected / totalExpected) * 100) : 0)}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-slate-500">
            <Wallet size={18} className="text-slate-500" />
            <span className="text-sm font-medium">{t.dashboard.netIncome}</span>
          </div>
          <p className={`mt-3 text-2xl font-bold ${netIncome >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>{formatCurrency(netIncome)}</p>
          <p className="mt-1 text-sm text-slate-500">{t.dashboard.inOut(formatCurrency(totalCollected), formatCurrency(totalExpenses))}</p>
          {/* A branch is charged only its own; what nobody gave a branch is said, so it can be given one. */}
          {summary.finance.expensesWithoutOffice > 0 && (
            <p className="mt-2 text-xs text-amber-700">{t.dashboard.expensesWithoutOffice(formatCurrency(summary.finance.expensesWithoutOffice))}</p>
          )}
        </div>
      </div>

      {/* Payment alerts */}
      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-5">
          <div className="flex items-center gap-2">
            <AlertCircle size={18} className="text-rose-600" />
            <h3 className="text-sm font-semibold text-rose-900">{t.dashboard.overdueTitle}</h3>
          </div>
          {summary.payments.overdue === 0 ? (
            <p className="mt-3 text-sm text-rose-600">{t.dashboard.overdueEmpty}</p>
          ) : (
            <div className="mt-3 space-y-2">
              {summary.payments.overdueItems.map((p) => (
                <div key={`${p.studentId}:${p.courseId}:${p.monthKey}`} className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2">
                  <span className="min-w-0 truncate text-sm text-slate-700">
                    {p.studentName} <span className="text-slate-400">· {formatMonth(p.monthKey)}</span>
                  </span>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="text-sm font-medium text-slate-900">{formatCurrency(p.owed)}</span>
                    <Badge status="overdue" />
                  </div>
                </div>
              ))}
              {summary.payments.overdue > summary.payments.overdueItems.length && (
                <p className="px-1 text-xs text-rose-600">{t.dashboard.overdueMore(summary.payments.overdue - summary.payments.overdueItems.length)}</p>
              )}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-5">
          <div className="flex items-center gap-2">
            <AlertCircle size={18} className="text-amber-600" />
            <h3 className="text-sm font-semibold text-amber-900">{t.dashboard.pendingTitle}</h3>
          </div>
          {summary.payments.pending === 0 ? (
            <p className="mt-3 text-sm text-amber-600">{t.dashboard.pendingEmpty}</p>
          ) : (
            <div className="mt-3 space-y-2">
              {pendingPayments.slice(0, 5).map((p) => (
                <div key={p.id} className="flex items-center justify-between rounded-lg bg-white px-3 py-2">
                  <span className="text-sm text-slate-700">{p.studentName} — {formatMonth(p.billingMonth.slice(0, 7))}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-slate-900">{formatCurrency(Number(p.amount))}</span>
                    <Badge status={p.status} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
