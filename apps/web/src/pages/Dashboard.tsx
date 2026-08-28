import { useState } from 'react';
import { formatCurrency, formatMonth } from '@/lib/format';
import { PageHeader, Spinner, Badge } from '@/components/ui';
import { Users, BookOpen, Wallet, TrendingUp, AlertCircle, GraduationCap, Building2 } from 'lucide-react';
import { useDashboard, useOffices, usePayments } from '@/queries/hooks';

export function Dashboard() {
  const [officeFilter, setOfficeFilter] = useState<string>('all');

  // One aggregate query. The old version pulled six whole tables into the
  // browser and reduced them here, so its cost grew with the organization;
  // these are COUNT and SUM queries whose cost barely moves.
  const { data: summary, isLoading: loading } = useDashboard(
    officeFilter === 'all' ? undefined : officeFilter,
  );
  const { data: officeData } = useOffices({ pageSize: 100 });
  const offices = officeData?.items ?? [];

  // Just the five rows each preview shows, rather than every payment in the
  // organization filtered down in the browser.
  const { data: overdueData } = usePayments({ status: 'overdue', pageSize: 5 });
  const { data: pendingData } = usePayments({ status: 'pending', pageSize: 5 });
  const overduePayments = overdueData?.items ?? [];
  const pendingPayments = pendingData?.items ?? [];

  if (loading || !summary) return <Spinner />;

  const currentMonthKey = summary.monthKey;
  const totalExpected = summary.finance.billedThisMonth;
  const totalCollected = summary.finance.collectedThisMonth;
  const totalExpenses = summary.finance.expensesThisMonth;
  const netIncome = summary.finance.netThisMonth;

  const stats = [
    { label: 'Active Students', value: summary.students.active.toString(), icon: <Users size={22} />, color: 'bg-sky-50 text-sky-600' },
    { label: 'Active Groups', value: summary.courses.active.toString(), icon: <BookOpen size={22} />, color: 'bg-teal-50 text-teal-600' },
    { label: 'Active Enrollments', value: summary.enrollments.active.toString(), icon: <GraduationCap size={22} />, color: 'bg-indigo-50 text-indigo-600' },
    { label: `Collected — ${formatMonth(currentMonthKey)}`, value: formatCurrency(totalCollected), icon: <Wallet size={22} />, color: 'bg-emerald-50 text-emerald-600' },
  ];

  const selectedOffice = offices.find((o) => o.id === officeFilter);

  return (
    <div>
      <PageHeader title="Dashboard" subtitle={selectedOffice ? `${selectedOffice.name} — overview of activity and finances.` : "Overview of your education center's activity and finances."} />

      {/* Office filter */}
      <div className="mb-6 flex items-center gap-2">
        <Building2 size={18} className="text-slate-400" />
        <select value={officeFilter} onChange={(e) => setOfficeFilter(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500">
          <option value="all">All Offices</option>
          {offices.map((o) => (
            <option key={o.id} value={o.id}>{o.name}</option>
          ))}
        </select>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${stat.color}`}>{stat.icon}</div>
            </div>
            <p className="mt-4 text-2xl font-bold text-slate-900">{stat.value}</p>
            <p className="mt-1 text-sm text-slate-500">{stat.label}</p>
          </div>
        ))}
      </div>

      {/* Finance summary */}
      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-slate-500">
            <TrendingUp size={18} className="text-emerald-600" />
            <span className="text-sm font-medium">Expected Revenue</span>
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900">{formatCurrency(totalExpected)}</p>
          <p className="mt-1 text-sm text-slate-500">{formatMonth(currentMonthKey)}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-slate-500">
            <Wallet size={18} className="text-sky-600" />
            <span className="text-sm font-medium">Collected</span>
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900">{formatCurrency(totalCollected)}</p>
          <p className="mt-1 text-sm text-slate-500">{totalExpected > 0 ? Math.round((totalCollected / totalExpected) * 100) : 0}% of expected</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-slate-500">
            <Wallet size={18} className="text-slate-500" />
            <span className="text-sm font-medium">Net Income</span>
          </div>
          <p className={`mt-3 text-2xl font-bold ${netIncome >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>{formatCurrency(netIncome)}</p>
          <p className="mt-1 text-sm text-slate-500">{formatCurrency(totalCollected)} in — {formatCurrency(totalExpenses)} out</p>
        </div>
      </div>

      {/* Payment alerts */}
      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-5">
          <div className="flex items-center gap-2">
            <AlertCircle size={18} className="text-rose-600" />
            <h3 className="text-sm font-semibold text-rose-900">Overdue Payments</h3>
          </div>
          {summary.payments.overdue === 0 ? (
            <p className="mt-3 text-sm text-rose-600">No overdue payments. Everything is on track.</p>
          ) : (
            <div className="mt-3 space-y-2">
              {overduePayments.slice(0, 5).map((p) => (
                <div key={p.id} className="flex items-center justify-between rounded-lg bg-white px-3 py-2">
                  <span className="text-sm text-slate-700">{p.studentName}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-slate-900">{formatCurrency(Number(p.amount))}</span>
                    <Badge status="overdue" />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-5">
          <div className="flex items-center gap-2">
            <AlertCircle size={18} className="text-amber-600" />
            <h3 className="text-sm font-semibold text-amber-900">Pending Payments</h3>
          </div>
          {summary.payments.pending === 0 ? (
            <p className="mt-3 text-sm text-amber-600">No pending payments this period.</p>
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
