import { Fragment, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight, HandCoins, Wallet } from 'lucide-react';
import { currentMonthKey } from '@edu/core';
import { SALARY_STATUSES, type SalaryRowDto, type SalaryStatus } from '@edu/contracts';
import { MonthPicker } from '@/components/MonthPicker';
import { Button, EmptyState, PageHeader, Spinner } from '@/components/ui';
import { PayParts } from '@/components/salaries/Adjustments';
import {
  PayoutModal,
  SalaryBreakdown,
  SalaryStatusBadge,
  SalaryTerms,
  SalaryWorked,
  SetTariffModal,
} from '@/components/salaries/SalaryParts';
import { useI18n } from '@/i18n';
import { labelOf } from '@/i18n/text';
import { formatCurrency } from '@/lib/format';
import { useCan } from '@/lib/permissions';
import { signed } from '@/lib/salaryParts';
import { useSalaryMonth } from '@/queries/salaries';
import { phoneCardLabels } from '@/lib/phoneCards';

/**
 * Teacher salaries for one month (course centres). The month's pay is worked
 * out by the server from the registers, the dated terms, the work periods, and
 * the KPI and penalties given for it (each a line of its own under the total);
 * this page only shows it and records payouts. Nothing here touches Expenses.
 */
export function Salaries() {
  const { t } = useI18n();
  const can = useCan();
  const [thisMonth] = useState(() => currentMonthKey('Asia/Tashkent'));
  const [month, setMonth] = useState(thisMonth);
  const [status, setStatus] = useState<SalaryStatus | 'all'>('all');
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [paying, setPaying] = useState<SalaryRowDto | null>(null);
  const [setting, setSetting] = useState<SalaryRowDto | null>(null);
  const { data, isLoading, error } = useSalaryMonth(month);

  // "No tariff set" lists everyone without one, a KPI in the month or not: with
  // a KPI or a penalty the status follows the amounts instead.
  const rows = (data?.rows ?? []).filter(
    (r) => status === 'all' || (status === 'noTariff' ? r.salaryType === null : r.status === status),
  );
  const current = data ? data.month === data.today.slice(0, 7) : month === thisMonth;
  const latest = data?.today.slice(0, 7) ?? thisMonth;

  return (
    <div>
      <PageHeader title={t.salaries.title} subtitle={t.salaries.subtitle} />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <MonthPicker
          value={month}
          onChange={(m) => { setMonth(m); setOpenRow(null); }}
          current={latest}
          min={data?.firstMonth}
          max={latest}
          previousLabel={t.common.previous}
          nextLabel={t.common.next}
        />
        {current && (
          <span className="inline-flex items-center rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-700">
            {t.salaries.running}
          </span>
        )}
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as SalaryStatus | 'all')}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500 sm:ml-auto"
        >
          <option value="all">{t.salaries.filterAll}</option>
          {SALARY_STATUSES.map((s) => (
            <option key={s} value={s}>{s === 'none' ? t.status.free : labelOf(t.status, s)}</option>
          ))}
        </select>
      </div>

      {data && !data.hasTariffs && (
        <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {t.salaries.noTariffsYet}{' '}
          {can('settings.view') && (
            <Link to="/settings/salaryTariffs" className="font-medium underline">{t.salaries.goToTariffs}</Link>
          )}
        </p>
      )}

      {data && (
        <div className={`mb-4 grid grid-cols-1 gap-3 ${data.totals.overpaid > 0 ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
          <Tile label={t.salaries.tiles.total} value={formatCurrency(data.totals.total)}>
            {(data.totals.kpi > 0 || data.totals.penalties > 0) && (
              <p className="mt-1 flex flex-wrap gap-x-3 text-xs">
                {data.totals.kpi > 0 && (
                  <span className="whitespace-nowrap text-emerald-700">
                    {t.salaries.adjustments.kinds.kpi}: {signed('kpi', data.totals.kpi)}
                  </span>
                )}
                {data.totals.penalties > 0 && (
                  <span className="whitespace-nowrap text-rose-700">
                    {t.salaries.adjustments.penalties}: {signed('penalty', data.totals.penalties)}
                  </span>
                )}
              </p>
            )}
          </Tile>
          <Tile label={t.salaries.tiles.paid} value={formatCurrency(data.totals.paid)} tone="text-emerald-600" />
          <Tile label={t.salaries.tiles.owed} value={formatCurrency(data.totals.owed)} tone="text-rose-600" />
          {data.totals.overpaid > 0 && (
            <Tile label={t.salaries.tiles.overpaid} value={formatCurrency(data.totals.overpaid)} tone="text-violet-700" />
          )}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {isLoading ? (
          <Spinner />
        ) : error ? (
          <p className="px-6 py-8 text-sm text-rose-600">{error.message}</p>
        ) : rows.length === 0 ? (
          <EmptyState icon={<HandCoins size={32} />} title={t.salaries.emptyTitle} description={t.salaries.emptyBody} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full phone-cards" style={phoneCardLabels([t.salaries.columns.teacher, t.salaries.columns.tariff, t.salaries.columns.worked, t.salaries.columns.total, t.salaries.columns.paid, t.salaries.columns.owed, t.salaries.columns.status, t.common.actions])}>
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">{t.salaries.columns.teacher}</th>
                  <th className="px-4 py-3">{t.salaries.columns.tariff}</th>
                  <th className="px-4 py-3">{t.salaries.columns.worked}</th>
                  <th className="px-4 py-3 text-right">{t.salaries.columns.total}</th>
                  <th className="px-4 py-3 text-right">{t.salaries.columns.paid}</th>
                  <th className="px-4 py-3 text-right">{t.salaries.columns.owed}</th>
                  <th className="px-4 py-3">{t.salaries.columns.status}</th>
                  <th className="px-4 py-3 text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const open = openRow === row.teacherId;
                  return (
                    <Fragment key={row.teacherId}>
                      <tr className="align-top transition hover:bg-slate-50/50">
                        <td data-phone="title" className="px-4 py-3">
                          <Link to={`/teachers/${row.teacherId}`} className="font-medium text-slate-900 hover:text-sky-700 hover:underline">
                            {row.teacherName}
                          </Link>
                          {row.teacherStatus === 'inactive' && <p className="text-xs text-slate-400">{t.status.inactive}</p>}
                        </td>
                        <td className="px-4 py-3">
                          {row.salaryType ? (
                            <SalaryTerms row={row} />
                          ) : current ? (
                            <div>
                              <p className="text-sm text-slate-500">{t.status.noTariff}</p>
                              {can('salaries.tariffs') && (
                                <button onClick={() => setSetting(row)} className="mt-0.5 text-xs font-medium text-sky-700 hover:underline">
                                  {t.salaries.setTariff}
                                </button>
                              )}
                            </div>
                          ) : (
                            <p className="text-sm text-slate-400">{t.salaries.noTariffThisMonth}</p>
                          )}
                        </td>
                        <td className="px-4 py-3"><SalaryWorked row={row} /></td>
                        <td className="px-4 py-3 text-right text-sm font-medium text-slate-900">
                          {row.total === null ? '—' : formatCurrency(row.total)}
                          {row.salary !== null && current && (
                            <p className="text-xs font-normal text-slate-400">
                              {row.salaryType === 'monthly' ? t.salaries.wholeMonth : t.salaries.soFar}
                            </p>
                          )}
                          <PayParts row={row} />
                        </td>
                        <td className="px-4 py-3 text-right text-sm text-emerald-700">{formatCurrency(row.paid)}</td>
                        <td className="px-4 py-3 text-right text-sm text-rose-700">
                          {formatCurrency(row.owed)}
                          {row.overpaid > 0 && <p className="text-xs text-violet-700">+{formatCurrency(row.overpaid)}</p>}
                        </td>
                        <td className="px-4 py-3"><SalaryStatusBadge status={row.status} /></td>
                        <td data-phone="actions" className="px-4 py-3">
                          {/* Wraps where the table is short of room, so Details stays in sight. */}
                          <div className="flex flex-wrap justify-end gap-1">
                            {can('salaries.pay') && row.owed > 0 && (
                              <Button size="sm" onClick={() => setPaying(row)}>
                                <Wallet size={14} /> {t.salaries.pay}
                              </Button>
                            )}
                            <button
                              onClick={() => setOpenRow(open ? null : row.teacherId)}
                              className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1.5 text-xs font-medium text-slate-500 transition hover:bg-slate-100"
                              aria-expanded={open}
                            >
                              {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />} {t.salaries.open}
                            </button>
                          </div>
                        </td>
                      </tr>
                      {open && (
                        <tr className="bg-slate-50/60">
                          <td colSpan={8} className="px-4 py-4">
                            <SalaryBreakdown teacherId={row.teacherId} teacherName={row.teacherName} month={month} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {paying && data && (
        <PayoutModal
          open
          onClose={() => setPaying(null)}
          teacherId={paying.teacherId}
          teacherName={paying.teacherName}
          month={month}
          owed={paying.owed}
          today={data.today}
        />
      )}
      {setting && (
        <SetTariffModal open onClose={() => setSetting(null)} teacherId={setting.teacherId} teacherName={setting.teacherName} />
      )}
    </div>
  );
}

function Tile({
  label,
  value,
  tone = 'text-slate-900',
  children,
}: {
  label: string;
  value: string;
  tone?: string;
  children?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-medium text-slate-400">{label}</p>
      <p className={`mt-1 text-xl font-bold ${tone}`}>{value}</p>
      {children}
    </div>
  );
}
