import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle,
  ChevronLeft,
  ChevronRight,
  Layers,
  Search,
  TrendingDown,
  Wallet,
} from 'lucide-react';
import type { DebtorRowDto, DebtorStudentDto, DebtorsMode } from '@edu/contracts';
import { currentMonthKey, formatContactPhone } from '@edu/core';
import { MonthPicker } from '@/components/MonthPicker';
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
import {
  useAllCourses,
  useDebouncedValue,
  useDebtors,
  useRecordPayment,
  useSettings,
} from '@/queries/hooks';
import { useI18n } from '@/i18n';
import { labelOf } from '@/i18n/text';
import { useCan } from '@/lib/permissions';
import { useAuth } from '@/lib/auth';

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
 *
 * Two ways to count, both worked out by the server: Oylik is one billing month
 * (the current one included before it is due), Jami is every month already
 * past its due date, one line per student that opens to show the months.
 */
export function Debtors() {
  const can = useCan();
  // A course centre's month counts from its 1st and is overdue after the 5th; a school's is due at its end.
  const { organization } = useAuth();
  const isCentre = organization?.type === 'course_center';
  const { t } = useI18n();
  const [mode, setMode] = useState<DebtorsMode>('month');
  const [thisMonth] = useState(() => currentMonthKey('Asia/Tashkent'));
  const [monthKey, setMonthKey] = useState(thisMonth);
  const [courseId, setCourseId] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(() => new Set());
  const debouncedSearch = useDebouncedValue(search, 300);

  const [payTarget, setPayTarget] = useState<DebtorRowDto | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('cash');
  const [payError, setPayError] = useState<string | null>(null);

  const { data: settings } = useSettings();
  const { data: courseData } = useAllCourses();
  const { data, isLoading } = useDebtors({
    mode,
    month: mode === 'month' ? monthKey : undefined,
    courseId: courseId || undefined,
    search: debouncedSearch || undefined,
    page,
    pageSize: 50,
  });
  const recordPayment = useRecordPayment();

  // Ended groups stay in the list: their students can still owe for them.
  const groups = useMemo(
    () => [...(courseData ?? [])].sort((a, b) => a.name.localeCompare(b.name)),
    [courseData],
  );

  const students = data?.items ?? [];
  const summary = data?.summary ?? { students: 0, entries: 0, totalOwed: 0 };
  const canPay = can('payments.create');

  const changeMonth = (key: string) => {
    setMonthKey(key);
    setPage(1);
  };

  const changeMode = (next: DebtorsMode) => {
    setMode(next);
    setPage(1);
  };

  const toggleOpen = (studentId: string) =>
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });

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

  const monthRow = (row: DebtorRowDto, className = '') => (
    <MonthRow
      key={`${row.courseId}:${row.monthKey}`}
      row={row}
      className={className}
      canPay={canPay}
      busy={recordPayment.isPending}
      onRecord={() => openPay(row)}
      onMarkPaid={() => void submitPayment(row, row.owed, payMethod || 'cash')}
    />
  );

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

      {/* Search and group on the left; month and Oylik/Jami pushed to the right
          end, the switch last so it stays put when Jami hides the month. */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-80 lg:w-96">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            maxLength={100}
            placeholder={t.debtors.searchPlaceholder}
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
          />
        </div>

        <select
          value={courseId}
          onChange={(e) => {
            setCourseId(e.target.value);
            setPage(1);
          }}
          aria-label={t.common.group}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 transition focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500 sm:w-56"
        >
          <option value="">{t.debtors.allGroups}</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>

        <div className="flex flex-wrap items-center gap-3 sm:ml-auto">
          {mode === 'month' && (
            <MonthPicker
              value={monthKey}
              onChange={changeMonth}
              current={thisMonth}
              previousLabel={t.debtors.previousMonth}
              nextLabel={t.debtors.nextMonth}
            />
          )}

          <div
            role="group"
            aria-label={t.debtors.countBy}
            className="inline-flex shrink-0 rounded-lg border border-slate-300 bg-white p-0.5"
          >
            {(['month', 'total'] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                onClick={() => changeMode(m)}
                className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
                  mode === m ? 'bg-sky-600 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m === 'month' ? t.debtors.modeMonth : t.debtors.modeTotal}
              </button>
            ))}
          </div>
        </div>
      </div>

      {mode === 'total' && (
        <p className="-mt-1 mb-4 text-sm text-slate-500">{isCentre ? t.debtors.totalHintCentre : t.debtors.totalHint}</p>
      )}

      {/* The server caps how far it will expand rather than silently returning
          a short list, so say so when it happens. */}
      {data?.truncated && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {t.debtors.truncated}
        </div>
      )}

      {isLoading ? (
        <Spinner />
      ) : students.length === 0 ? (
        <EmptyState
          icon={debouncedSearch.trim() ? <Search size={40} /> : <CheckCircle size={40} />}
          title={debouncedSearch.trim() ? t.common.nothingFoundTitle : t.debtors.emptyTitle}
          description={
            debouncedSearch.trim()
              ? t.common.nothingFoundBody
              : mode === 'total'
                ? t.debtors.emptyTotal
                : t.debtors.emptyMonth(formatMonth(monthKey))
          }
        />
      ) : mode === 'total' ? (
        <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          {students.map((s) => {
            const open = openIds.has(s.studentId);
            return (
              <div key={s.studentId}>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => toggleOpen(s.studentId)}
                  className="flex w-full items-center gap-3 px-5 py-3 text-left transition hover:bg-slate-50"
                >
                  <ChevronRight
                    size={16}
                    className={`shrink-0 text-slate-400 transition-transform ${open ? 'rotate-90' : ''}`}
                  />
                  <div className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-3">
                    <p className="truncate text-sm font-semibold text-slate-900">{s.studentName}</p>
                    <p className="text-xs text-slate-500">{phoneOf(s) ?? t.debtors.noPhone}</p>
                  </div>
                  <div className="shrink-0 text-right sm:flex sm:items-baseline sm:gap-4">
                    <p className="text-xs text-slate-500 sm:order-first">
                      {t.debtors.unpaidMonthCount(s.rows.length)}
                    </p>
                    <p className="text-sm font-semibold text-rose-600">{formatCurrency(s.owed)}</p>
                  </div>
                </button>
                {open && (
                  <div className="divide-y divide-slate-100 border-t border-slate-100 bg-slate-50/60">
                    {s.rows.map((row) => monthRow(row, 'sm:pl-12'))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-4">
          {students.map((s) => (
            <div
              key={s.studentId}
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/60 px-5 py-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{s.studentName}</p>
                  <p className="text-xs text-slate-500">{phoneOf(s) ?? t.debtors.noPhone}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold text-rose-600">{formatCurrency(s.owed)}</p>
                  <p className="text-xs text-slate-500">
                    {t.debtors.unpaidMonthCount(s.rows.length)}
                  </p>
                </div>
              </div>

              <div className="divide-y divide-slate-100">{s.rows.map((row) => monthRow(row))}</div>
            </div>
          ))}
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

const phoneOf = (s: DebtorStudentDto): string | null => formatContactPhone(s.studentPhone ?? s.guardianPhone) || null;

/** One unpaid month of one group, with the buttons that settle it. */
function MonthRow({
  row,
  className,
  canPay,
  busy,
  onRecord,
  onMarkPaid,
}: {
  row: DebtorRowDto;
  className: string;
  canPay: boolean;
  busy: boolean;
  onRecord: () => void;
  onMarkPaid: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className={`flex flex-wrap items-center justify-between gap-3 px-5 py-3 ${className}`}>
      <div className="min-w-0">
        <p className="truncate text-sm text-slate-800">{row.courseName}</p>
        <p className="text-xs text-slate-500">
          {formatMonth(row.monthKey)}
          {row.dueDate ? t.debtors.due(formatDate(row.dueDate)) : ''}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="text-right">
          <p className="text-sm font-medium text-slate-900">{formatCurrency(row.owed)}</p>
          {row.amountPaid > 0 && (
            <p className="text-xs text-slate-500">
              {t.debtors.partlyPaid(formatCurrency(row.amountPaid), formatCurrency(row.amount))}
            </p>
          )}
        </div>
        <Badge status={row.status} />
        {canPay && (
          <>
            <Button variant="secondary" onClick={onRecord}>
              <Wallet size={16} /> {t.debtors.record}
            </Button>
            <Button onClick={onMarkPaid} disabled={busy}>
              <CheckCircle size={16} /> {t.debtors.markPaid}
            </Button>
          </>
        )}
      </div>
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
