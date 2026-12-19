import { formatCurrency, formatDate } from '@/lib/format';
import type { TimelineBalance } from '@edu/contracts';
import { monthLabel, shortMonthLabel, summarizeTimeline, type MonthEntry, type MonthStatus } from '@/lib/paymentTimeline';
import { CheckCircle, XCircle, AlertCircle, Clock, MinusCircle, Calendar } from 'lucide-react';
import { useI18n } from '@/i18n';
import { labelOf } from '@/i18n/text';
import { phoneCardLabels } from '@/lib/phoneCards';

const statusConfig: Record<MonthStatus, { color: string; bg: string; icon: React.ReactNode }> = {
  paid: { color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', icon: <CheckCircle size={16} /> },
  partial: { color: 'text-orange-700', bg: 'bg-orange-50 border-orange-200', icon: <MinusCircle size={16} /> },
  unpaid: { color: 'text-rose-700', bg: 'bg-rose-50 border-rose-200', icon: <XCircle size={16} /> },
  overdue: { color: 'text-rose-700', bg: 'bg-rose-100 border-rose-300', icon: <AlertCircle size={16} /> },
  upcoming: { color: 'text-slate-500', bg: 'bg-slate-50 border-slate-200', icon: <Clock size={16} /> },
  not_enrolled: { color: 'text-slate-400', bg: 'bg-slate-50 border-slate-200', icon: <Calendar size={16} /> },
  // A month that costs nothing: neither paid nor owed.
  free: { color: 'text-slate-500', bg: 'bg-slate-50 border-slate-200', icon: <MinusCircle size={16} /> },
};

interface PaymentTimelineProps {
  entries: MonthEntry[];
  /** The server's sums for these months: outstanding is what is late, as on Debtors, not the months to come. */
  balance: TimelineBalance;
  courseName: string;
  courseFee: number;
  hasEndDate: boolean;
  compact?: boolean;
}

export function PaymentTimeline({ entries, balance, hasEndDate, compact = false }: PaymentTimelineProps) {
  const summary = summarizeTimeline(entries);
  const { t } = useI18n();

  return (
    <div className="space-y-4">
      {/* Summary bar */}
      <div className="flex flex-wrap gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700">
          <CheckCircle size={14} /> {summary.paid} {t.status.paid}
        </span>
        {summary.partial > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-orange-50 px-3 py-1.5 text-xs font-medium text-orange-700">
            <MinusCircle size={14} /> {summary.partial} {t.status.partial}
          </span>
        )}
        {summary.unpaid > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700">
            <XCircle size={14} /> {summary.unpaid} {t.status.unpaid}
          </span>
        )}
        {summary.overdue > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-rose-100 px-3 py-1.5 text-xs font-medium text-rose-700">
            <AlertCircle size={14} /> {summary.overdue} {t.status.overdue}
          </span>
        )}
        {summary.upcoming > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-500">
            <Clock size={14} /> {summary.upcoming} {t.status.upcoming}
          </span>
        )}
      </div>

      {/* Totals */}
      <div className="grid grid-cols-3 gap-3 rounded-xl bg-slate-50 p-4">
        <div>
          <p className="text-xs text-slate-400">{t.common.totalBilled}</p>
          <p className="mt-1 text-lg font-bold text-slate-900">{formatCurrency(balance.billed)}</p>
        </div>
        <div>
          <p className="text-xs text-slate-400">{t.common.totalPaid}</p>
          <p className="mt-1 text-lg font-bold text-emerald-600">{formatCurrency(balance.paid)}</p>
        </div>
        <div>
          <p className="text-xs text-slate-400">{t.common.outstanding}</p>
          <p className="mt-1 text-lg font-bold text-rose-600">{formatCurrency(balance.outstanding)}</p>
        </div>
        {balance.overpaid > 0 && (
          <p className="col-span-3 text-xs font-medium text-violet-700">{t.timeline.overpaid(formatCurrency(balance.overpaid))}</p>
        )}
      </div>

      {!hasEndDate && (
        <p className="flex items-center gap-1.5 text-xs text-slate-400">
          <Clock size={12} /> {t.timeline.noEndDate}
        </p>
      )}

      {/* Month grid */}
      {compact ? (
        <div className="flex flex-wrap gap-1.5">
          {entries.map((entry) => {
            const cfg = statusConfig[entry.status];
            return (
              <div
                key={entry.monthKey}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${cfg.bg} ${cfg.color}`}
                title={t.timeline.tooltip(monthLabel(entry.monthKey), t.status[entry.status], formatCurrency(entry.owed))}
              >
                {cfg.icon}
                <span>{shortMonthLabel(entry.monthKey)}</span>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full table-fixed phone-cards" style={phoneCardLabels([t.common.month, t.common.status, t.timeline.fee, t.timeline.discount, t.common.billed, t.common.paid, t.common.owed, t.common.dueDate, t.common.method])}>
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="px-3 py-2.5 w-[15%]">{t.common.month}</th>
                <th className="px-3 py-2.5 w-[12%]">{t.common.status}</th>
                <th className="px-3 py-2.5 w-[12%]">{t.timeline.fee}</th>
                <th className="px-3 py-2.5 w-[11%]">{t.timeline.discount}</th>
                <th className="px-3 py-2.5 w-[12%]">{t.common.billed}</th>
                <th className="px-3 py-2.5 w-[12%]">{t.common.paid}</th>
                <th className="px-3 py-2.5 w-[12%]">{t.common.owed}</th>
                <th className="px-3 py-2.5 w-[10%]">{t.common.dueDate}</th>
                <th className="px-3 py-2.5 w-[4%]">{t.common.method}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {entries.map((entry) => {
                const cfg = statusConfig[entry.status];
                return (
                  <tr key={entry.monthKey} className="transition hover:bg-slate-50/50">
                    <td data-phone="title" className="px-3 py-3 text-sm font-medium text-slate-900 whitespace-nowrap">{monthLabel(entry.monthKey)}</td>
                    <td className="px-3 py-3">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${cfg.bg} ${cfg.color} whitespace-nowrap`}>
                        {cfg.icon}
                        {t.status[entry.status]}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-sm text-slate-600 whitespace-nowrap">{formatCurrency(entry.baseFee)}</td>
                    <td className="px-3 py-3 text-sm text-slate-500 whitespace-nowrap">
                      {entry.discountAmount > 0 ? (
                        <span className="text-amber-600">-{formatCurrency(entry.discountAmount)}</span>
                      ) : '—'}
                    </td>
                    <td className="px-3 py-3 text-sm text-slate-600 whitespace-nowrap">
                      {formatCurrency(entry.amount)}
                      {/* A Kunlik month: how many of its lessons it charges for. */}
                      {entry.lessons && (
                        <span className="block text-xs text-slate-400">{t.timeline.lessons(entry.lessons.charged, entry.lessons.total)}</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-sm text-emerald-600 whitespace-nowrap">{formatCurrency(entry.amountPaid)}</td>
                    <td className={`px-3 py-3 text-sm font-medium whitespace-nowrap ${entry.owed > 0 ? 'text-rose-600' : 'text-slate-400'}`}>
                      {formatCurrency(entry.owed)}
                      {entry.overpaid > 0 && (
                        <span className="block text-xs font-medium text-violet-700">{t.timeline.overpaid(formatCurrency(entry.overpaid))}</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-sm text-slate-500 whitespace-nowrap">{formatDate(entry.dueDate)}</td>
                    <td className="px-3 py-3 text-sm capitalize text-slate-500 whitespace-nowrap">{labelOf(t.paymentMethods, entry.paymentMethod)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
