import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '@/lib/supabase';
import { formatCurrency, formatMonth, getMonthKey, getMonthLabel, formatDate } from '@/lib/format';
import { logAction } from '@/lib/logger';
import { useAuth } from '@/lib/auth';
import { PageHeader, Button, Modal, Input, Select, Textarea, Badge, EmptyState, Spinner } from '@/components/ui';
import { Wallet, Search, Plus, Trash2, ChevronLeft, ChevronRight, Pencil, CheckCircle, Filter } from 'lucide-react';
import type { Payment, Student, Course, PaymentStatus, PaymentType, Settings as SettingsType, Office } from '@/types/database';

const emptyForm = {
  student_id: '',
  course_id: '',
  amount: 0,
  amount_paid: 0,
  billing_month: getMonthKey(new Date()),
  due_date: '',
  status: 'pending' as PaymentStatus,
  payment_type: 'monthly' as PaymentType,
  payment_method: '',
  notes: '',
};

export function Payments() {
  const { organization } = useAuth();
  const [payments, setPayments] = useState<Payment[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [settings, setSettings] = useState<SettingsType | null>(null);
  const [offices, setOffices] = useState<Office[]>([]);
  const [loading, setLoading] = useState(true);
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

  const fetchData = async () => {
    setLoading(true);
    const [paymentsRes, studentsRes, coursesRes, settingsRes, officesRes] = await Promise.all([
      supabase.from('payments').select('*, student:students(*), course:courses(*)').eq('organization_id', organization?.id).order('created_at', { ascending: false }),
      supabase.from('students').select('*').eq('organization_id', organization?.id).eq('status', 'active'),
      supabase.from('courses').select('*').eq('organization_id', organization?.id),
      supabase.from('settings').select('*').eq('organization_id', organization?.id).maybeSingle(),
      supabase.from('offices').select('*').eq('organization_id', organization?.id).eq('is_active', true).order('name'),
    ]);
    setPayments(paymentsRes.data ?? []);
    setStudents(studentsRes.data ?? []);
    setCourses(coursesRes.data ?? []);
    setSettings(settingsRes.data as SettingsType | null);
    setOffices(officesRes.data ?? []);
    setLoading(false);
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Monthly payments are filtered by the selected month; one-time payments show regardless of month
  const monthPayments = payments.filter((p) => {
    if (p.payment_type === 'one_time') return true;
    return p.billing_month.startsWith(monthKey);
  });

  const filtered = monthPayments.filter((p) => {
    const name = `${p.student?.first_name ?? ''} ${p.student?.last_name ?? ''}`;
    const matchesSearch = !search || name.toLowerCase().includes(search.toLowerCase()) || p.course?.name.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'all' || p.status === statusFilter;
    const matchesType = typeFilter === 'all' || p.payment_type === typeFilter;
    return matchesSearch && matchesStatus && matchesType;
  });

  // Summary: only monthly payments counted against the selected month
  const monthlyForMonth = payments.filter((p) => p.payment_type === 'monthly' && p.billing_month.startsWith(monthKey));
  const totalExpected = monthlyForMonth.reduce((sum, p) => sum + Number(p.amount), 0);
  const totalCollected = monthlyForMonth.reduce((sum, p) => sum + Number(p.amount_paid), 0);
  const totalOutstanding = totalExpected - totalCollected;

  const changeMonth = (delta: number) => {
    const d = new Date(monthDate);
    d.setMonth(d.getMonth() + delta);
    setMonthDate(d);
  };

  const openAdd = () => {
    setEditing(null);
    setForm({ ...emptyForm, billing_month: monthKey, payment_method: settings?.payment_methods[0] ?? '' });
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (p: Payment) => {
    setEditing(p);
    setForm({
      student_id: p.student_id,
      course_id: p.course_id,
      amount: Number(p.amount),
      amount_paid: Number(p.amount_paid),
      billing_month: p.billing_month.slice(0, 7),
      due_date: p.due_date ?? '',
      status: p.status,
      payment_type: p.payment_type,
      payment_method: p.payment_method ?? '',
      notes: p.notes ?? '',
    });
    setError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);

    if (!form.student_id || !form.course_id) {
      setError('Please select a student and a group.');
      setSaving(false);
      return;
    }

    const payload = {
      student_id: form.student_id,
      course_id: form.course_id,
      amount: form.amount,
      amount_paid: form.amount_paid,
      billing_month: `${form.billing_month}-01`,
      due_date: form.due_date || null,
      status: form.status,
      payment_type: form.payment_type,
      payment_method: form.payment_method || null,
      notes: form.notes || null,
      paid_at: form.status === 'paid' ? (editing?.paid_at ?? new Date().toISOString()) : null,
      organization_id: organization?.id,
    };

    let updateError: string | null = null;

    if (editing) {
      const { error } = await supabase.from('payments').update(payload).eq('id', editing.id);
      if (error) {
        updateError = error.message;
        setError(error.message);
      } else await logAction({ entity_type: 'payment', entity_id: editing.id, entity_name: `${editing.student?.first_name} ${editing.student?.last_name}`, action: 'updated', description: `Payment updated for ${editing.student?.first_name} ${editing.student?.last_name} (${editing.course?.name})` });
    } else {
      const { data, error } = await supabase.from('payments').insert(payload).select().single();
      if (error) {
        updateError = error.message;
        setError(error.message);
      } else {
        const student = students.find((s) => s.id === form.student_id);
        const course = courses.find((c) => c.id === form.course_id);
        await logAction({ entity_type: 'payment', entity_id: data.id, entity_name: `${student?.first_name} ${student?.last_name}`, action: 'created', description: `${form.payment_type === 'one_time' ? 'One-time' : 'Monthly'} payment of ${formatCurrency(form.amount)} added for ${student?.first_name} ${student?.last_name} (${course?.name})` });
      }
    }

    setSaving(false);
    if (!updateError) {
      setModalOpen(false);
      fetchData();
    }
  };

  const handleDelete = async (p: Payment) => {
    if (!confirm('Delete this payment record?')) return;
    await supabase.from('payments').delete().eq('id', p.id);
    await logAction({ entity_type: 'payment', entity_id: p.id, entity_name: `${p.student?.first_name} ${p.student?.last_name}`, action: 'deleted', description: `Payment deleted for ${p.student?.first_name} ${p.student?.last_name} (${p.course?.name})` });
    fetchData();
  };

  const handleMarkPaid = async (p: Payment) => {
    const update = { amount_paid: Number(p.amount), status: 'paid' as PaymentStatus, paid_at: new Date().toISOString(), payment_method: p.payment_method ?? 'cash' };
    await supabase.from('payments').update(update).eq('id', p.id);
    await logAction({ entity_type: 'payment', entity_id: p.id, entity_name: `${p.student?.first_name} ${p.student?.last_name}`, action: 'marked_paid', description: `Payment marked as fully paid for ${p.student?.first_name} ${p.student?.last_name} (${p.course?.name})` });
    fetchData();
  };

  const availableCourses = courses.filter((c) => c.is_active);

  return (
    <div>
      <PageHeader
        title="Payments"
        subtitle="Manually record and track student tuition and one-time payments."
        action={<Button onClick={openAdd}><Plus size={18} /> Add Payment</Button>}
      />

      {/* Month selector */}
      <div className="mb-4 flex items-center gap-3">
        <button onClick={() => changeMonth(-1)} className="rounded-lg border border-slate-300 p-2 text-slate-600 transition hover:bg-slate-50"><ChevronLeft size={18} /></button>
        <div className="min-w-[180px] text-center"><span className="text-base font-semibold text-slate-900">{getMonthLabel(monthDate)}</span></div>
        <button onClick={() => changeMonth(1)} className="rounded-lg border border-slate-300 p-2 text-slate-600 transition hover:bg-slate-50"><ChevronRight size={18} /></button>
        <span className="ml-2 text-xs text-slate-400">(monthly payments filter by month; one-time payments always show)</span>
      </div>

      {/* Summary cards */}
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-500">Total Billed (Monthly)</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{formatCurrency(totalExpected)}</p>
          <p className="mt-1 text-xs text-slate-400">{monthlyForMonth.length} records — {getMonthLabel(monthDate)}</p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5 shadow-sm">
          <p className="text-sm font-medium text-emerald-600">Collected</p>
          <p className="mt-2 text-2xl font-bold text-emerald-700">{formatCurrency(totalCollected)}</p>
          <p className="mt-1 text-xs text-emerald-500">{totalExpected > 0 ? Math.round((totalCollected / totalExpected) * 100) : 0}% collected</p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-5 shadow-sm">
          <p className="text-sm font-medium text-amber-600">Outstanding</p>
          <p className="mt-2 text-2xl font-bold text-amber-700">{formatCurrency(totalOutstanding)}</p>
          <p className="mt-1 text-xs text-amber-500">Awaiting payment</p>
        </div>
      </div>

      {/* Filters */}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search student or group..." className="w-full rounded-lg border border-slate-300 py-2 pl-10 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500" />
        </div>
        <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500">
          <option value="all">All Types</option>
          <option value="monthly">Monthly</option>
          <option value="one_time">One-Time</option>
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500">
          <option value="all">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="partial">Partial</option>
          <option value="paid">Paid</option>
          <option value="overdue">Overdue</option>
        </select>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <Spinner />
        ) : filtered.length === 0 ? (
          <EmptyState icon={<Wallet size={32} />} title="No payment records" description="Click 'Add Payment' to manually create a payment record for a student." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-6 py-3">Student</th>
                  <th className="px-6 py-3">Group</th>
                  <th className="px-6 py-3">Type</th>
                  <th className="px-6 py-3">Billed</th>
                  <th className="px-6 py-3">Paid</th>
                  <th className="px-6 py-3">Method</th>
                  <th className="px-6 py-3">Due Date</th>
                  <th className="px-6 py-3">Status</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => (
                  <tr key={p.id} className="transition hover:bg-slate-50/50">
                    <td className="px-6 py-4 font-medium text-slate-900">{p.student?.first_name} {p.student?.last_name}</td>
                    <td className="px-6 py-4 text-sm text-slate-600">{p.course?.name ?? '—'}</td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${p.payment_type === 'one_time' ? 'bg-violet-50 text-violet-700' : 'bg-sky-50 text-sky-700'}`}>
                        {p.payment_type === 'one_time' ? 'One-Time' : 'Monthly'}
                      </span>
                      {p.payment_type === 'monthly' && (
                        <span className="ml-1 text-xs text-slate-400">{formatMonth(p.billing_month.slice(0, 7))}</span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-sm font-medium text-slate-900">{formatCurrency(Number(p.amount))}</td>
                    <td className="px-6 py-4 text-sm text-emerald-600">{formatCurrency(Number(p.amount_paid))}</td>
                    <td className="px-6 py-4 text-sm capitalize text-slate-500">{p.payment_method ?? '—'}</td>
                    <td className="px-6 py-4 text-sm text-slate-500">{formatDate(p.due_date)}</td>
                    <td className="px-6 py-4"><Badge status={p.status} /></td>
                    <td className="px-6 py-4">
                      <div className="flex justify-end gap-1">
                        {p.status !== 'paid' && (
                          <button onClick={() => handleMarkPaid(p)} className="rounded-lg p-2 text-slate-400 transition hover:bg-emerald-50 hover:text-emerald-600" title="Mark as fully paid">
                            <CheckCircle size={16} />
                          </button>
                        )}
                        <button onClick={() => openEdit(p)} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600" title="Edit">
                          <Pencil size={16} />
                        </button>
                        <button onClick={() => handleDelete(p)} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600" title="Delete">
                          <Trash2 size={16} />
                        </button>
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
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Payment' : 'Add Payment'} size="md">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Select label="Payment Type" value={form.payment_type} onChange={(e) => setForm({ ...form, payment_type: e.target.value as PaymentType })}>
              <option value="monthly">Monthly</option>
              <option value="one_time">One-Time</option>
            </Select>
            <Select label="Student *" value={form.student_id} onChange={(e) => setForm({ ...form, student_id: e.target.value })} required>
              <option value="">Select a student...</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>{s.first_name} {s.last_name}</option>
              ))}
            </Select>
          </div>
          <Select label="Group *" value={form.course_id} onChange={(e) => setForm({ ...form, course_id: e.target.value })} required>
            <option value="">Select a group...</option>
            {availableCourses.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </Select>
          <div className="grid grid-cols-2 gap-4">
            <Input label="Amount (so'm) *" type="number" step="1" min={0} required value={form.amount || ''} onChange={(e) => setForm({ ...form, amount: parseFloat(e.target.value) || 0 })} />
            <Input label="Amount Paid (so'm)" type="number" step="1" min={0} value={form.amount_paid || ''} onChange={(e) => setForm({ ...form, amount_paid: parseFloat(e.target.value) || 0 })} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            {form.payment_type === 'monthly' ? (
              <Input label="Billing Month *" type="month" required value={form.billing_month} onChange={(e) => setForm({ ...form, billing_month: e.target.value })} />
            ) : (
              <Input label="Date *" type="date" required value={form.billing_month.length >= 7 ? form.billing_month.slice(0, 7) + (form.billing_month.length > 7 ? '' : '') : form.billing_month} onChange={(e) => setForm({ ...form, billing_month: e.target.value })} />
            )}
            <Input label="Due Date" type="date" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Select label="Status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as PaymentStatus })}>
              <option value="pending">Pending</option>
              <option value="partial">Partial</option>
              <option value="paid">Paid</option>
              <option value="overdue">Overdue</option>
            </Select>
            <Select label="Payment Method" value={form.payment_method} onChange={(e) => setForm({ ...form, payment_method: e.target.value })}>
              <option value="">Not specified</option>
              {settings?.payment_methods.map((m) => (
                <option key={m} value={m}>{m.charAt(0).toUpperCase() + m.slice(1)}</option>
              ))}
            </Select>
          </div>
          <Textarea label="Notes" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Payment'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
