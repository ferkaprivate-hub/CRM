import { formatCurrency, formatDate } from '@/lib/format';
import { shortMonthLabel, summarizeTimeline, type MonthEntry, type MonthStatus } from '@/lib/paymentTimeline';
import { Badge } from '@/components/ui';
import { CheckCircle, XCircle, AlertCircle, Clock, MinusCircle, Calendar } from 'lucide-react';

const statusConfig: Record<MonthStatus, { color: string; bg: string; icon: React.ReactNode; label: string }> = {
  paid: { color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', icon: <CheckCircle size={16} />, label: 'Paid' },
  partial: { color: 'text-orange-700', bg: 'bg-orange-50 border-orange-200', icon: <MinusCircle size={16} />, label: 'Partial' },
  unpaid: { color: 'text-rose-700', bg: 'bg-rose-50 border-rose-200', icon: <XCircle size={16} />, label: 'Unpaid' },
  overdue: { color: 'text-rose-700', bg: 'bg-rose-100 border-rose-300', icon: <AlertCircle size={16} />, label: 'Overdue' },
  upcoming: { color: 'text-slate-500', bg: 'bg-slate-50 border-slate-200', icon: <Clock size={16} />, label: 'Upcoming' },
  not_enrolled: { color: 'text-slate-400', bg: 'bg-slate-50 border-slate-200', icon: <Calendar size={16} />, label: 'Not Enrolled' },
};

interface PaymentTimelineProps {
  entries: MonthEntry[];
  courseName: string;
  courseFee: number;
  hasEndDate: boolean;
  compact?: boolean;
}

export function PaymentTimeline({ entries, courseName, courseFee, hasEndDate, compact = false }: PaymentTimelineProps) {
  const summary = summarizeTimeline(entries);

  return (
    <div className="space-y-4">
      {/* Summary bar */}
      <div className="flex flex-wrap gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700">
          <CheckCircle size={14} /> {summary.paid} Paid
        </span>
        {summary.partial > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-orange-50 px-3 py-1.5 text-xs font-medium text-orange-700">
            <MinusCircle size={14} /> {summary.partial} Partial
          </span>
        )}
        {summary.unpaid > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700">
            <XCircle size={14} /> {summary.unpaid} Unpaid
          </span>
        )}
        {summary.overdue > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-rose-100 px-3 py-1.5 text-xs font-medium text-rose-700">
            <AlertCircle size={14} /> {summary.overdue} Overdue
          </span>
        )}
        {summary.upcoming > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-500">
            <Clock size={14} /> {summary.upcoming} Upcoming
          </span>
        )}
      </div>

      {/* Totals */}
      <div className="grid grid-cols-3 gap-3 rounded-xl bg-slate-50 p-4">
        <div>
          <p className="text-xs text-slate-400">Total Billed</p>
          <p className="mt-1 text-lg font-bold text-slate-900">{formatCurrency(summary.totalBilled)}</p>
        </div>
        <div>
          <p className="text-xs text-slate-400">Total Paid</p>
          <p className="mt-1 text-lg font-bold text-emerald-600">{formatCurrency(summary.totalPaid)}</p>
        </div>
        <div>
          <p className="text-xs text-slate-400">Outstanding</p>
          <p className="mt-1 text-lg font-bold text-rose-600">{formatCurrency(summary.totalOwed)}</p>
        </div>
      </div>

      {!hasEndDate && (
        <p className="flex items-center gap-1.5 text-xs text-slate-400">
          <Clock size={12} /> No end date set — showing current and previous months only. Future months will appear once the group gets an end date.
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
                title={`${entry.monthLabel}: ${cfg.label} — ${formatCurrency(entry.owed)} owed`}
              >
                {cfg.icon}
                <span>{shortMonthLabel(entry.monthKey)}</span>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full table-fixed">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="px-3 py-2.5 w-[15%]">Month</th>
                <th className="px-3 py-2.5 w-[12%]">Status</th>
                <th className="px-3 py-2.5 w-[12%]">Fee</th>
                <th className="px-3 py-2.5 w-[11%]">Discount</th>
                <th className="px-3 py-2.5 w-[12%]">Billed</th>
                <th className="px-3 py-2.5 w-[12%]">Paid</th>
                <th className="px-3 py-2.5 w-[12%]">Owed</th>
                <th className="px-3 py-2.5 w-[10%]">Due Date</th>
                <th className="px-3 py-2.5 w-[4%]">Method</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {entries.map((entry) => {
                const cfg = statusConfig[entry.status];
                return (
                  <tr key={entry.monthKey} className="transition hover:bg-slate-50/50">
                    <td className="px-3 py-3 text-sm font-medium text-slate-900 whitespace-nowrap">{entry.monthLabel}</td>
                    <td className="px-3 py-3">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${cfg.bg} ${cfg.color} whitespace-nowrap`}>
                        {cfg.icon}
                        {cfg.label}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-sm text-slate-600 whitespace-nowrap">{formatCurrency(entry.baseFee)}</td>
                    <td className="px-3 py-3 text-sm text-slate-500 whitespace-nowrap">
                      {entry.discountAmount > 0 ? (
                        <span className="text-amber-600">-{formatCurrency(entry.discountAmount)}</span>
                      ) : '—'}
                    </td>
                    <td className="px-3 py-3 text-sm text-slate-600 whitespace-nowrap">{formatCurrency(entry.amount)}</td>
                    <td className="px-3 py-3 text-sm text-emerald-600 whitespace-nowrap">{formatCurrency(entry.amountPaid)}</td>
                    <td className={`px-3 py-3 text-sm font-medium whitespace-nowrap ${entry.owed > 0 ? 'text-rose-600' : 'text-slate-400'}`}>{formatCurrency(entry.owed)}</td>
                    <td className="px-3 py-3 text-sm text-slate-500 whitespace-nowrap">{formatDate(entry.dueDate)}</td>
                    <td className="px-3 py-3 text-sm capitalize text-slate-500 whitespace-nowrap">{entry.paymentMethod ?? '—'}</td>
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
