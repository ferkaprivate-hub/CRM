import { useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle,
  ChevronLeft,
  ChevronRight,
  Layers,
  Search,
  TrendingDown,
  Wallet,
} from 'lucide-react';
import type { DebtorRowDto } from '@edu/contracts';
import { addMonths, currentMonthKey } from '@edu/core';
import { formatCurrency, formatDate, formatMonth } from '@/lib/format';
import {
  PageHeader,
  Button,
  Badge,
  Spinner,
  EmptyState,
  Modal,
  Input,
  Select,
} from '@/components/ui';
import { ApiError } from '@/api/http';
import { useDebouncedValue, useDebtors, useRecordPayment, useSettings } from '@/queries/hooks';
import { useI18n } from '@/i18n';
import { labelOf } from '@/i18n/text';
import { useCan } from '@/lib/permissions';

/**
 * Who owes what.
 *
 * This page used to carry the billing engine: it fetched payments, students,
 * enrollments, offices, settings and discounts, expanded every enrolment into a
 * month-by-month timeline in the browser, and then branched on whether a month
 * was "virtual" to decide between an INSERT and an UPDATE.
 *
 * All of that is now one GET and one POST. The server owns the expansion, and
 * `POST /payments/record` decides insert-vs-update itself — which also means a
 * discounted month materialises at the discounted figure rather than whatever
 * the client happened to compute.
 */
export function Debtors() {
  const can = useCan();
  const { t } = useI18n();
  const [monthKey, setMonthKey] = useState(() => currentMonthKey('Asia/Tashkent'));
  const [showAllMonths, setShowAllMonths] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebouncedValue(search, 300);

  const [payTarget, setPayTarget] = useState<DebtorRowDto | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('cash');
  const [payError, setPayError] = useState<string | null>(null);

  const { data: settings } = useSettings();
  const { data, isLoading } = useDebtors({
    month: monthKey,
    all: showAllMonths,
    search: debouncedSearch || undefined,
    page,
    pageSize: 50,
  });
  const recordPayment = useRecordPayment();

  const rows = data?.items ?? [];
  const summary = data?.summary ?? { students: 0, entries: 0, totalOwed: 0 };

  const shiftMonth = (delta: number) => {
    setMonthKey((key) => addMonths(key, delta));
    setPage(1);
  };

  const openPay = (row: DebtorRowDto) => {
    setPayTarget(row);
    setPayAmount(String(row.owed));
    setPayMethod(settings?.paymentMethods?.[0] ?? 'cash');
    setPayError(null);
  };

  const submitPayment = async (row: DebtorRowDto, amount: number, method: string) => {
    setPayError(null);
    try {
      await recordPayment.mutateAsync({
        studentId: row.studentId,
        courseId: row.courseId,
        billingMonth: row.monthKey,
        amount,
        paymentMethod: method,
      });
      setPayTarget(null);
    } catch (err) {
      setPayError(
        err instanceof ApiError ? err.message : t.debtors.failed,
      );
    }
  };

  // Group by student so one person's several unpaid months read as one block.
  const byStudent = new Map<string, DebtorRowDto[]>();
  for (const row of rows) {
    const list = byStudent.get(row.studentId);
    if (list) list.push(row);
    else byStudent.set(row.studentId, [row]);
  }

  return (
    <div>
      <PageHeader
        title={t.debtors.title}
        subtitle={t.debtors.subtitle}
      />

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <SummaryCard
          icon={<AlertTriangle size={22} />}
          tone="bg-rose-50 text-rose-600"
          label={t.debtors.studentsInArrears}
          value={String(summary.students)}
        />
        <SummaryCard
          icon={<Layers size={22} />}
          tone="bg-amber-50 text-amber-600"
          label={t.debtors.unpaidMonths}
          value={String(summary.entries)}
        />
        <SummaryCard
          icon={<TrendingDown size={22} />}
          tone="bg-slate-100 text-slate-700"
          label={t.debtors.totalOutstanding}
          value={formatCurrency(summary.totalOwed)}
        />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white">
          <button
            onClick={() => shiftMonth(-1)}
            disabled={showAllMonths}
            className="p-2 text-slate-500 transition hover:text-slate-900 disabled:opacity-40"
            aria-label={t.debtors.previousMonth}
          >
            <ChevronLeft size={18} />
          </button>
          <span className="min-w-[9rem] text-center text-sm font-medium text-slate-900">
            {showAllMonths ? t.debtors.allMonths : formatMonth(monthKey)}
          </span>
          <button
            onClick={() => shiftMonth(1)}
            disabled={showAllMonths}
            className="p-2 text-slate-500 transition hover:text-slate-900 disabled:opacity-40"
            aria-label={t.debtors.nextMonth}
          >
            <ChevronRight size={18} />
          </button>
        </div>

        <button
          onClick={() => {
            setShowAllMonths((v) => !v);
            setPage(1);
          }}
          className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition ${
            showAllMonths
              ? 'border-sky-300 bg-sky-50 text-sky-700'
              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Calendar size={16} />
          {showAllMonths ? t.debtors.showingEvery : t.debtors.showEvery}
        </button>

        <div className="relative min-w-[14rem] flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={t.debtors.searchPlaceholder}
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
          />
        </div>
      </div>

      {/* The server caps how far it will expand rather than silently returning
          a short list, so say so when it happens. */}
      {data?.truncated && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {t.debtors.truncated}
        </div>
      )}

      {isLoading ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<CheckCircle size={40} />}
          title={t.debtors.emptyTitle}
          description={
            showAllMonths
              ? t.debtors.emptyAll
              : t.debtors.emptyMonth(formatMonth(monthKey))
          }
        />
      ) : (
        <div className="space-y-4">
          {[...byStudent.entries()].map(([studentId, studentRows]) => {
            const first = studentRows[0];
            const owed = studentRows.reduce((sum, r) => sum + r.owed, 0);
            return (
              <div
                key={studentId}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/60 px-5 py-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{first.studentName}</p>
                    <p className="text-xs text-slate-500">
                      {first.studentPhone ?? first.guardianPhone ?? t.debtors.noPhone}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold text-rose-600">{formatCurrency(owed)}</p>
                    <p className="text-xs text-slate-500">
                      {t.debtors.unpaidMonthCount(studentRows.length)}
                    </p>
                  </div>
                </div>

                <div className="divide-y divide-slate-100">
                  {studentRows.map((row) => (
                    <div
                      key={`${row.courseId}:${row.monthKey}`}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm text-slate-800">{row.courseName}</p>
                        <p className="text-xs text-slate-500">
                          {formatMonth(row.monthKey)}
                          {row.dueDate ? t.debtors.due(formatDate(row.dueDate)) : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <p className="text-sm font-medium text-slate-900">
                            {formatCurrency(row.owed)}
                          </p>
                          {row.amountPaid > 0 && (
                            <p className="text-xs text-slate-500">
                              {t.debtors.partlyPaid(formatCurrency(row.amountPaid), formatCurrency(row.amount))}
                            </p>
                          )}
                        </div>
                        <Badge status={row.status} />
                        {can('payments.create') && (
                          <Button variant="secondary" onClick={() => openPay(row)}>
                            <Wallet size={16} /> {t.debtors.record}
                          </Button>
                        )}
                        <Button
                          onClick={() => void submitPayment(row, row.owed, payMethod || 'cash')}
                          disabled={recordPayment.isPending}
                        >
                          <CheckCircle size={16} /> {t.debtors.markPaid}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {(data?.totalPages ?? 1) > 1 && (
        <div className="mt-6 flex items-center justify-between">
          <p className="text-sm text-slate-500">
            {t.debtors.pageSummary(data?.page ?? 1, data?.totalPages ?? 1, data?.total ?? 0)}
          </p>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={(data?.page ?? 1) <= 1}
            >
              <ChevronLeft size={16} /> {t.common.previous}
            </Button>
            <Button
              variant="secondary"
              onClick={() => setPage((p) => p + 1)}
              disabled={(data?.page ?? 1) >= (data?.totalPages ?? 1)}
            >
              {t.common.next} <ChevronRight size={16} />
            </Button>
          </div>
        </div>
      )}

      <Modal
        open={payTarget !== null}
        onClose={() => setPayTarget(null)}
        title={t.debtors.modalTitle}
        size="sm"
      >
        {payTarget && (
          <div className="space-y-4">
            <div className="rounded-lg bg-slate-50 px-4 py-3 text-sm">
              <p className="font-medium text-slate-900">{payTarget.studentName}</p>
              <p className="text-slate-500">
                {payTarget.courseName} · {formatMonth(payTarget.monthKey)}
              </p>
              <p className="mt-1 text-slate-700">
                {t.debtors.outstandingLine(formatCurrency(payTarget.owed))}
              </p>
            </div>

            <Input
              label={t.common.amount}
              type="number"
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
            />

            <Select
              label={t.common.paymentMethod}
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value)}
            >
              {(settings?.paymentMethods ?? ['cash']).map((m) => (
                <option key={m} value={m}>
                  {labelOf(t.paymentMethods, m)}
                </option>
              ))}
            </Select>

            {payError && <p className="text-sm text-rose-600">{payError}</p>}

            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setPayTarget(null)}>
                {t.common.cancel}
              </Button>
              <Button
                onClick={() =>
                  void submitPayment(payTarget, parseFloat(payAmount) || 0, payMethod)
                }
                disabled={recordPayment.isPending}
              >
                {recordPayment.isPending ? t.common.saving : t.debtors.recordPayment}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function SummaryCard({
  icon,
  tone,
  label,
  value,
}: {
  icon: React.ReactNode;
  tone: string;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${tone}`}>{icon}</div>
      <p className="mt-4 text-2xl font-bold text-slate-900">{value}</p>
      <p className="mt-1 text-sm text-slate-500">{label}</p>
    </div>
  );
}
