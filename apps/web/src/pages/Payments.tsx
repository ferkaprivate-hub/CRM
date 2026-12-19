import { useState, type FormEvent } from 'react';
import { paymentsApi } from '@/api/resources';
import {
  useAllCourses,
  useAllStudents,
  useDebouncedValue,
  useMarkPaid,
  usePayments,
  usePaymentTotals,
  useRefresh,
  useSettings,
} from '@/queries/hooks';
import { FINANCE_KEYS } from '@/queries/keys';
import { ApiError } from '@/api/http';
import { formatCurrency, formatMonth, getMonthKey, getMonthLabel, formatDate } from '@/lib/format';
import { PageHeader, Button, Modal, Input, Select, Textarea, Badge, EmptyState, Spinner } from '@/components/ui';
import { Pagination } from '@/components/Pagination';
import { usePages, useWithin } from '@/lib/usePages';
import { Wallet, Search, Plus, Trash2, ChevronLeft, ChevronRight, Pencil, CheckCircle } from 'lucide-react';
import type { Payment, PaymentType } from '@/types/database';
import { useI18n } from '@/i18n';
import { labelOf } from '@/i18n/text';
import { useCan } from '@/lib/permissions';
import { ask } from '@/lib/feedback';
import { phoneCardLabels } from '@/lib/phoneCards';

const emptyForm = {
  studentId: '',
  courseId: '',
  amount: 0,
  amountPaid: 0,
  billingMonth: getMonthKey(new Date()),
  dueDate: '',
  paymentType: 'monthly' as PaymentType,
  paymentMethod: '',
  notes: '',
};

export function Payments() {
  const can = useCan();
  const { t } = useI18n();
  const { data: settings } = useSettings();
  const markPaid = useMarkPaid();
  const refresh = useRefresh(FINANCE_KEYS);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [monthDate, setMonthDate] = useState(new Date());
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Payment | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const monthKey = getMonthKey(monthDate);

  // The server filters, searches and pages the records, and adds them up: the
  // browser used to hold the centre's 100 newest and sum those, so a busy month
  // showed less money than came in.
  const pages = usePages();
  const term = useDebouncedValue(search.trim());
  const filtering = Boolean(term) || statusFilter !== 'all' || typeFilter !== 'all';
  // Monthly payments of the chosen month; one-time payments show whatever their date.
  const { data, isLoading: loading, isPlaceholderData: turning } = usePayments({
    page: pages.page,
    pageSize: pages.perPage,
    month: monthKey,
    withOneTime: true,
    search: term || undefined,
    status: statusFilter === 'all' ? undefined : statusFilter,
    paymentType: typeFilter === 'all' ? undefined : typeFilter,
  });
  useWithin(pages, data?.total);
  // The three cards: every monthly payment of the month, whatever is searched for.
  const { data: totals } = usePaymentTotals({ month: monthKey, paymentType: 'monthly' });
  const totalBilled = totals?.billed ?? 0;
  const totalCollected = totals?.collected ?? 0;
  const totalOutstanding = totalBilled - totalCollected;

  // Who and which group a payment is for, loaded when the Add window opens. An
  // edit cannot change either, so it names the payment's own.
  const { data: students, isLoading: studentsLoading } = useAllStudents({ status: 'active' }, modalOpen && !editing);
  const { data: courses, isLoading: coursesLoading } = useAllCourses(modalOpen && !editing);

  const changeMonth = (delta: number) => {
    setMonthDate(new Date(monthDate.getFullYear(), monthDate.getMonth() + delta, 1));
    pages.restart();
  };

  const openAdd = () => {
    setEditing(null);
    setForm({ ...emptyForm, billingMonth: monthKey, paymentMethod: settings?.paymentMethods[0] ?? '' });
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (p: Payment) => {
    setEditing(p);
    setForm({
      studentId: p.studentId,
      courseId: p.courseId,
      amount: Number(p.amount),
      amountPaid: Number(p.amountPaid),
      billingMonth: p.billingMonth.slice(0, 7),
      dueDate: p.dueDate ?? '',
      paymentType: p.paymentType,
      paymentMethod: p.paymentMethod ?? '',
      notes: p.notes ?? '',
    });
    setError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);

    if (!form.studentId || !form.courseId) {
      setError(t.payments.selectBothError);
      setSaving(false);
      return;
    }

    // Exactly the fields each call accepts: the API refuses anything else.
    // The status is never sent — the server works it out from the amounts.
    const changes = {
      amount: form.amount,
      amountPaid: form.amountPaid,
      dueDate: form.dueDate || null,
      paymentMethod: form.paymentMethod || null,
      notes: form.notes || null,
    };

    try {
      if (editing) {
        await paymentsApi.update(editing.id, changes);
      } else {
        await paymentsApi.create({
          ...changes,
          studentId: form.studentId,
          courseId: form.courseId,
          billingMonth: form.billingMonth.slice(0, 7),
          paymentType: form.paymentType,
        });
      }
      setModalOpen(false);
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.payments.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (p: Payment) => {
    if (!(await ask({ message: t.payments.confirmDelete, action: 'delete' }))) return;
    await paymentsApi.remove(p.id);
    await refresh();
  };

  const handleMarkPaid = async (p: Payment) => {
    // One endpoint that settles the row, rather than the client computing
    // the new status and writing it back.
    await markPaid.mutateAsync({ id: p.id, paymentMethod: p.paymentMethod ?? undefined });
  };

  // A group takes payments before it starts, and none once it has ended.
  const availableCourses = (courses ?? []).filter((c) => c.phase !== 'ended');

  return (
    // Room below the list from `lg` up, where the support chat button floats over the corner (as on Groups).
    <div className="lg:pb-20">
      <PageHeader
        title={t.payments.title}
        subtitle={t.payments.subtitle}
        action={can('payments.create') && <Button onClick={openAdd}><Plus size={18} /> {t.payments.add}</Button>}
      />

      {/* Month selector */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <button onClick={() => changeMonth(-1)} className="rounded-lg border border-slate-300 p-2 text-slate-600 transition hover:bg-slate-50"><ChevronLeft size={18} /></button>
        <div className="min-w-[180px] text-center"><span className="text-base font-semibold text-slate-900">{getMonthLabel(monthDate)}</span></div>
        <button onClick={() => changeMonth(1)} className="rounded-lg border border-slate-300 p-2 text-slate-600 transition hover:bg-slate-50"><ChevronRight size={18} /></button>
        <span className="w-full text-xs text-slate-400 sm:ml-2 sm:w-auto">{t.payments.monthNote}</span>
      </div>

      {/* Summary cards */}
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-500">{t.payments.totalBilledMonthly}</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{totals ? formatCurrency(totalBilled) : '—'}</p>
          <p className="mt-1 text-xs text-slate-400">{t.payments.recordsIn(totals?.count ?? 0, getMonthLabel(monthDate))}</p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5 shadow-sm">
          <p className="text-sm font-medium text-emerald-600">{t.payments.collected}</p>
          <p className="mt-2 text-2xl font-bold text-emerald-700">{totals ? formatCurrency(totalCollected) : '—'}</p>
          <p className="mt-1 text-xs text-emerald-500">{t.payments.collectedPct(totalBilled > 0 ? Math.round((totalCollected / totalBilled) * 100) : 0)}</p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-5 shadow-sm">
          <p className="text-sm font-medium text-amber-600">{t.common.outstanding}</p>
          <p className="mt-2 text-2xl font-bold text-amber-700">{totals ? formatCurrency(totalOutstanding) : '—'}</p>
          <p className="mt-1 text-xs text-amber-500">{t.payments.awaiting}</p>
        </div>
      </div>

      {/* Filters */}
      <div ref={pages.top} className="mb-4 flex scroll-mt-[calc(5rem_+_var(--safe-top))] flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => { setSearch(e.target.value); pages.restart(); }} maxLength={100} placeholder={t.payments.searchPlaceholder} className="w-full rounded-lg border border-slate-300 py-2 pl-10 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500" />
        </div>
        <select value={typeFilter} onChange={(e) => { setTypeFilter(e.target.value); pages.restart(); }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500">
          <option value="all">{t.common.allTypes}</option>
          <option value="monthly">{t.paymentTypes.monthly}</option>
          <option value="one_time">{t.paymentTypes.one_time}</option>
        </select>
        <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); pages.restart(); }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500">
          <option value="all">{t.common.allStatuses}</option>
          <option value="pending">{t.status.pending}</option>
          <option value="partial">{t.status.partial}</option>
          <option value="paid">{t.status.paid}</option>
          <option value="overdue">{t.status.overdue}</option>
        </select>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading || !data ? (
          <Spinner />
        ) : data.total === 0 ? (
          <EmptyState
            icon={<Wallet size={32} />}
            title={filtering ? t.common.nothingFoundTitle : t.payments.emptyTitle}
            description={filtering ? t.common.nothingFoundBody : t.payments.emptyBody}
          />
        ) : (
          <div className={`overflow-x-auto transition-opacity ${turning ? 'pointer-events-none opacity-50 delay-150' : ''}`}>
            <table className="w-full phone-cards" style={phoneCardLabels([t.common.student, t.common.group, t.common.type, t.common.billed, t.common.paid, t.common.method, t.common.dueDate, t.common.status, t.common.actions])}>
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-6 py-3">{t.common.student}</th>
                  <th className="px-6 py-3">{t.common.group}</th>
                  <th className="px-6 py-3">{t.common.type}</th>
                  <th className="px-6 py-3">{t.common.billed}</th>
                  <th className="px-6 py-3">{t.common.paid}</th>
                  <th className="px-6 py-3">{t.common.method}</th>
                  <th className="px-6 py-3">{t.common.dueDate}</th>
                  <th className="px-6 py-3">{t.common.status}</th>
                  <th className="px-6 py-3 text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((p) => (
                  <tr key={p.id} className="transition hover:bg-slate-50/50">
                    <td data-phone="title" className="px-6 py-4 font-medium text-slate-900">{p.studentName}</td>
                    <td className="px-6 py-4 text-sm text-slate-600">{p.courseName ?? '—'}</td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${p.paymentType === 'one_time' ? 'bg-violet-50 text-violet-700' : 'bg-sky-50 text-sky-700'}`}>
                        {t.paymentTypes[p.paymentType]}
                      </span>
                      {p.paymentType === 'monthly' && (
                        <span className="ml-1 text-xs text-slate-400">{formatMonth(p.billingMonth.slice(0, 7))}</span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-sm font-medium text-slate-900">{formatCurrency(Number(p.amount))}</td>
                    <td className="px-6 py-4 text-sm text-emerald-600">{formatCurrency(Number(p.amountPaid))}</td>
                    <td className="px-6 py-4 text-sm capitalize text-slate-500">{labelOf(t.paymentMethods, p.paymentMethod)}</td>
                    <td className="px-6 py-4 text-sm text-slate-500">{formatDate(p.dueDate)}</td>
                    <td className="px-6 py-4"><Badge status={p.status} /></td>
                    <td data-phone="actions" className="px-6 py-4">
                      <div className="flex justify-end gap-1">
                        {p.status !== 'paid' && (
                          <button onClick={() => handleMarkPaid(p)} className="rounded-lg p-2 text-slate-400 transition hover:bg-emerald-50 hover:text-emerald-600" title={t.payments.markPaid}>
                            <CheckCircle size={16} />
                          </button>
                        )}
                        {can('payments.update') && (
                          <button onClick={() => openEdit(p)} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600" title={t.common.edit}>
                            <Pencil size={16} />
                          </button>
                        )}
                        {can('payments.delete') && (
                          <button onClick={() => handleDelete(p)} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600" title={t.common.delete}>
                            <Trash2 size={16} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && data.total > 0 && <Pagination {...pages} total={data.total} />}
      </div>

      {/* Add/Edit Payment Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? t.payments.editTitle : t.payments.add} size="md">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Select label={t.common.paymentType} value={form.paymentType} onChange={(e) => setForm({ ...form, paymentType: e.target.value as PaymentType })}>
              <option value="monthly">{t.paymentTypes.monthly}</option>
              <option value="one_time">{t.paymentTypes.one_time}</option>
            </Select>
            <Select label={`${t.common.student} *`} value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value })} required disabled={Boolean(editing)}>
              <option value="">{studentsLoading ? t.common.loading : t.payments.selectStudent}</option>
              {editing
                ? <option value={editing.studentId}>{editing.studentName}</option>
                : students?.map((s) => <option key={s.id} value={s.id}>{s.firstName} {s.lastName}</option>)}
            </Select>
          </div>
          <Select label={`${t.common.group} *`} value={form.courseId} onChange={(e) => setForm({ ...form, courseId: e.target.value })} required disabled={Boolean(editing)}>
            <option value="">{coursesLoading ? t.common.loading : t.payments.selectGroup}</option>
            {editing
              ? <option value={editing.courseId}>{editing.courseName}</option>
              : availableCourses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <div className="grid grid-cols-2 gap-4">
            <Input label={`${t.common.amountCurrency} *`} type="number" step="1" min={0} required value={form.amount || ''} onChange={(e) => setForm({ ...form, amount: parseFloat(e.target.value) || 0 })} />
            <Input label={t.payments.amountPaidCurrency} type="number" step="1" min={0} value={form.amountPaid || ''} onChange={(e) => setForm({ ...form, amountPaid: parseFloat(e.target.value) || 0 })} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            {form.paymentType === 'monthly' ? (
              <Input label={`${t.common.billingMonth} *`} type="month" required value={form.billingMonth} onChange={(e) => setForm({ ...form, billingMonth: e.target.value })} />
            ) : (
              <Input label={`${t.common.date} *`} type="date" required value={form.billingMonth.length >= 7 ? form.billingMonth.slice(0, 7) + (form.billingMonth.length > 7 ? '' : '') : form.billingMonth} onChange={(e) => setForm({ ...form, billingMonth: e.target.value })} />
            )}
            <Input label={t.common.dueDate} type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Select label={t.common.paymentMethod} value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}>
              <option value="">{t.common.notSpecified}</option>
              {settings?.paymentMethods.map((m) => (
                <option key={m} value={m}>{labelOf(t.paymentMethods, m)}</option>
              ))}
            </Select>
          </div>
          <Textarea label={t.common.notes} rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>{t.common.cancel}</Button>
            <Button type="submit" disabled={saving}>{saving ? t.common.saving : editing ? t.common.saveChanges : t.payments.add}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
