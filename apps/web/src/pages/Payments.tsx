import { useState, type FormEvent } from 'react';
import { paymentsApi } from '@/api/resources';
import { useCourses, useMarkPaid, usePayments, useRefresh, useSettings, useStudents } from '@/queries/hooks';
import { FINANCE_KEYS } from '@/queries/keys';
import { ApiError } from '@/api/http';
import { formatCurrency, formatMonth, getMonthKey, getMonthLabel, formatDate } from '@/lib/format';
import { PageHeader, Button, Modal, Input, Select, Textarea, Badge, EmptyState, Spinner } from '@/components/ui';
import { Wallet, Search, Plus, Trash2, ChevronLeft, ChevronRight, Pencil, CheckCircle } from 'lucide-react';
import type { Payment, PaymentStatus, PaymentType } from '@/types/database';
import { useI18n } from '@/i18n';
import { labelOf } from '@/i18n/text';
import { useCan } from '@/lib/permissions';

const emptyForm = {
  studentId: '',
  courseId: '',
  amount: 0,
  amountPaid: 0,
  billingMonth: getMonthKey(new Date()),
  dueDate: '',
  status: 'pending' as PaymentStatus,
  paymentType: 'monthly' as PaymentType,
  paymentMethod: '',
  notes: '',
};

export function Payments() {
  const can = useCan();
  const { t } = useI18n();
  const { data: paymentData, isLoading: loading } = usePayments({ pageSize: 100 });
  const payments = paymentData?.items ?? [];
  const { data: studentData } = useStudents({ status: 'active', pageSize: 100 });
  const students = studentData?.items ?? [];
  const { data: courseData } = useCourses({ pageSize: 100 });
  const courses = courseData?.items ?? [];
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



  // Monthly payments are filtered by the selected month; one-time payments show regardless of month
  const monthPayments = payments.filter((p) => {
    if (p.paymentType === 'one_time') return true;
    return p.billingMonth.startsWith(monthKey);
  });

  const filtered = monthPayments.filter((p) => {
    const name = `${p.studentName}`;
    const matchesSearch = !search || name.toLowerCase().includes(search.toLowerCase()) || p.courseName.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'all' || p.status === statusFilter;
    const matchesType = typeFilter === 'all' || p.paymentType === typeFilter;
    return matchesSearch && matchesStatus && matchesType;
  });

  // Summary: only monthly payments counted against the selected month
  const monthlyForMonth = payments.filter((p) => p.paymentType === 'monthly' && p.billingMonth.startsWith(monthKey));
  const totalExpected = monthlyForMonth.reduce((sum, p) => sum + Number(p.amount), 0);
  const totalCollected = monthlyForMonth.reduce((sum, p) => sum + Number(p.amountPaid), 0);
  const totalOutstanding = totalExpected - totalCollected;

  const changeMonth = (delta: number) => {
    const d = new Date(monthDate);
    d.setMonth(d.getMonth() + delta);
    setMonthDate(d);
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
      status: p.status,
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

    const payload = {
      studentId: form.studentId,
      courseId: form.courseId,
      amount: form.amount,
      amountPaid: form.amountPaid,
      billingMonth: `${form.billingMonth}-01`,
      dueDate: form.dueDate || null,
      status: form.status,
      paymentType: form.paymentType,
      paymentMethod: form.paymentMethod || null,
      notes: form.notes || null,
      paidAt: form.status === 'paid' ? (editing?.paidAt ?? new Date().toISOString()) : null,
    };

    try {
      if (editing) {
        await paymentsApi.update(editing.id, payload);
      } else {
        await paymentsApi.create(payload);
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
    if (!confirm(t.payments.confirmDelete)) return;
    await paymentsApi.remove(p.id);
    await refresh();
  };

  const handleMarkPaid = async (p: Payment) => {
    const _update = { amountPaid: Number(p.amount), status: 'paid' as PaymentStatus, paidAt: new Date().toISOString(), paymentMethod: p.paymentMethod ?? 'cash' };
    // One endpoint that settles the row, rather than the client computing
    // the new status and writing it back.
    await markPaid.mutateAsync({ id: p.id, paymentMethod: p.paymentMethod ?? undefined });
  };

  // A school's group takes payments before it starts, and none once it has
  // ended; a centre's while it is switched on.
  const availableCourses = courses.filter((c) => (c.phase ? c.phase !== 'ended' : c.isActive));

  return (
    <div>
      <PageHeader
        title={t.payments.title}
        subtitle={t.payments.subtitle}
        action={can('payments.create') && <Button onClick={openAdd}><Plus size={18} /> {t.payments.add}</Button>}
      />

      {/* Month selector */}
      <div className="mb-4 flex items-center gap-3">
        <button onClick={() => changeMonth(-1)} className="rounded-lg border border-slate-300 p-2 text-slate-600 transition hover:bg-slate-50"><ChevronLeft size={18} /></button>
        <div className="min-w-[180px] text-center"><span className="text-base font-semibold text-slate-900">{getMonthLabel(monthDate)}</span></div>
        <button onClick={() => changeMonth(1)} className="rounded-lg border border-slate-300 p-2 text-slate-600 transition hover:bg-slate-50"><ChevronRight size={18} /></button>
        <span className="ml-2 text-xs text-slate-400">{t.payments.monthNote}</span>
      </div>

      {/* Summary cards */}
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-500">{t.payments.totalBilledMonthly}</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{formatCurrency(totalExpected)}</p>
          <p className="mt-1 text-xs text-slate-400">{t.payments.recordsIn(monthlyForMonth.length, getMonthLabel(monthDate))}</p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5 shadow-sm">
          <p className="text-sm font-medium text-emerald-600">{t.payments.collected}</p>
          <p className="mt-2 text-2xl font-bold text-emerald-700">{formatCurrency(totalCollected)}</p>
          <p className="mt-1 text-xs text-emerald-500">{t.payments.collectedPct(totalExpected > 0 ? Math.round((totalCollected / totalExpected) * 100) : 0)}</p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-5 shadow-sm">
          <p className="text-sm font-medium text-amber-600">{t.common.outstanding}</p>
          <p className="mt-2 text-2xl font-bold text-amber-700">{formatCurrency(totalOutstanding)}</p>
          <p className="mt-1 text-xs text-amber-500">{t.payments.awaiting}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t.payments.searchPlaceholder} className="w-full rounded-lg border border-slate-300 py-2 pl-10 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500" />
        </div>
        <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500">
          <option value="all">{t.common.allTypes}</option>
          <option value="monthly">{t.paymentTypes.monthly}</option>
          <option value="one_time">{t.paymentTypes.one_time}</option>
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500">
          <option value="all">{t.common.allStatuses}</option>
          <option value="pending">{t.status.pending}</option>
          <option value="partial">{t.status.partial}</option>
          <option value="paid">{t.status.paid}</option>
          <option value="overdue">{t.status.overdue}</option>
        </select>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <Spinner />
        ) : filtered.length === 0 ? (
          <EmptyState icon={<Wallet size={32} />} title={t.payments.emptyTitle} description={t.payments.emptyBody} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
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
                {filtered.map((p) => (
                  <tr key={p.id} className="transition hover:bg-slate-50/50">
                    <td className="px-6 py-4 font-medium text-slate-900">{p.studentName}</td>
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
                    <td className="px-6 py-4">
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
      </div>

      {/* Add/Edit Payment Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? t.payments.editTitle : t.payments.add} size="md">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Select label={t.common.paymentType} value={form.paymentType} onChange={(e) => setForm({ ...form, paymentType: e.target.value as PaymentType })}>
              <option value="monthly">{t.paymentTypes.monthly}</option>
              <option value="one_time">{t.paymentTypes.one_time}</option>
            </Select>
            <Select label={`${t.common.student} *`} value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value })} required>
              <option value="">{t.payments.selectStudent}</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>{s.firstName} {s.lastName}</option>
              ))}
            </Select>
          </div>
          <Select label={`${t.common.group} *`} value={form.courseId} onChange={(e) => setForm({ ...form, courseId: e.target.value })} required>
            <option value="">{t.payments.selectGroup}</option>
            {availableCourses.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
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
            <Select label={t.common.status} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as PaymentStatus })}>
              <option value="pending">{t.status.pending}</option>
              <option value="partial">{t.status.partial}</option>
              <option value="paid">{t.status.paid}</option>
              <option value="overdue">{t.status.overdue}</option>
            </Select>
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
