import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { formatCurrency, formatMonth, getMonthKey, getMonthLabel, formatDate } from '@/lib/format';
import { logAction } from '@/lib/logger';
import { useAuth } from '@/lib/auth';
import { PageHeader, Button, Badge, Spinner, EmptyState, Modal, Input, Select } from '@/components/ui';
import { PaymentTimeline } from '@/components/PaymentTimeline';
import { buildPaymentTimeline } from '@/lib/paymentTimeline';
import { AlertTriangle, Search, ChevronLeft, ChevronRight, CheckCircle, Wallet, TrendingDown, Calendar, Layers } from 'lucide-react';
import type { Payment, Student, Course, Office, Enrollment, PaymentStatus, PaymentType, Settings as SettingsType, StudentDiscount } from '@/types/database';

interface DebtorEntry {
  key: string;
  student: Student;
  course: Course | undefined;
  enrollment: Enrollment;
  monthKey: string;
  monthLabel: string;
  paymentType: 'monthly' | 'one_time';
  baseFee: number;
  billed: number;
  paid: number;
  owed: number;
  status: PaymentStatus;
  paymentId: string | null;
  dueDate: string | null;
  discountAmount: number;
  discountName: string | null;
  isVirtual: boolean;
}

export function Debtors() {
  const { organization } = useAuth();
  const [payments, setPayments] = useState<Payment[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [offices, setOffices] = useState<Office[]>([]);
  const [settings, setSettings] = useState<SettingsType | null>(null);
  const [allDiscounts, setAllDiscounts] = useState<StudentDiscount[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [officeFilter, setOfficeFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [monthDate, setMonthDate] = useState(new Date());
  const [showAllMonths, setShowAllMonths] = useState(false);
  const [payModal, setPayModal] = useState<DebtorEntry | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('cash');
  const [saving, setSaving] = useState(false);
  const [monthsModalStudent, setMonthsModalStudent] = useState<Student | null>(null);

  const monthKey = getMonthKey(monthDate);
  const currentMonthKey = getMonthKey(new Date());

  const fetchData = async () => {
    setLoading(true);
    const [paymentsRes, studentsRes, coursesRes, enrollmentsRes, officesRes, settingsRes, discountsRes] = await Promise.all([
      supabase.from('payments').select('*, student:students(*), course:courses(*)').eq('organization_id', organization?.id),
      supabase.from('students').select('*').eq('organization_id', organization?.id),
      supabase.from('courses').select('*').eq('organization_id', organization?.id),
      supabase.from('enrollments').select('*, student:students(*), course:courses(*)').eq('organization_id', organization?.id).eq('status', 'active'),
      supabase.from('offices').select('*').eq('organization_id', organization?.id).eq('is_active', true).order('name'),
      supabase.from('settings').select('*').eq('organization_id', organization?.id).maybeSingle(),
      supabase.from('student_discounts').select('*, discount:discounts(*)').eq('organization_id', organization?.id),
    ]);
    setPayments(paymentsRes.data ?? []);
    setStudents(studentsRes.data ?? []);
    setCourses(coursesRes.data ?? []);
    setEnrollments(enrollmentsRes.data ?? []);
    setOffices(officesRes.data ?? []);
    setSettings(settingsRes.data as SettingsType | null);
    setAllDiscounts((discountsRes.data ?? []) as StudentDiscount[]);
    setLoading(false);
  };

  useEffect(() => {
    fetchData();
  }, []);

  const changeMonth = (delta: number) => {
    const d = new Date(monthDate);
    d.setMonth(d.getMonth() + delta);
    setMonthDate(d);
  };

  // Build debtor entries from timelines + existing payments
  const buildDebtorEntries = (): DebtorEntry[] => {
    const entries: DebtorEntry[] = [];

    // Monthly: from timelines for each active enrollment
    for (const e of enrollments) {
      const course = e.course;
      if (!course) continue;
      const student = e.student ?? students.find((s) => s.id === e.student_id);
      if (!student) continue;

      const studentPayments = payments.filter((p) => p.student_id === e.student_id);
      const studentDiscountsForEnrollment = allDiscounts.filter((sd) => sd.student_id === e.student_id && sd.course_id === e.course_id);
      const timeline = buildPaymentTimeline(e, course, studentPayments, currentMonthKey, studentDiscountsForEnrollment);

      for (const t of timeline) {
        if (t.status === 'paid' || t.status === 'upcoming' || t.status === 'not_enrolled') continue;
        const status: PaymentStatus = t.status === 'unpaid' ? 'pending' : t.status === 'overdue' ? 'overdue' : 'partial';
        entries.push({
          key: t.paymentId ?? `virtual_${e.student_id}_${e.course_id}_${t.monthKey}`,
          student,
          course,
          enrollment: e,
          monthKey: t.monthKey,
          monthLabel: t.monthLabel,
          paymentType: 'monthly',
          baseFee: t.baseFee,
          billed: t.amount,
          paid: t.amountPaid,
          owed: t.owed,
          status,
          paymentId: t.paymentId,
          dueDate: t.dueDate,
          discountAmount: t.discountAmount,
          discountName: t.discountName,
          isVirtual: t.paymentId === null,
        });
      }
    }

    // One-time: from existing unpaid payment records
    for (const p of payments) {
      if (p.payment_type !== 'one_time' || p.status === 'paid') continue;
      const student = p.student ?? students.find((s) => s.id === p.student_id);
      if (!student) continue;
      entries.push({
        key: p.id,
        student,
        course: p.course,
        enrollment: enrollments.find((e) => e.student_id === p.student_id && e.course_id === p.course_id) ?? { id: '', student_id: p.student_id, course_id: p.course_id, enrollment_date: '', status: 'active', individual_monthly_fee: 0, created_at: '' } as Enrollment,
        monthKey: p.billing_month.slice(0, 7),
        monthLabel: formatDate(p.billing_month),
        paymentType: 'one_time',
        baseFee: Number(p.amount),
        billed: Number(p.amount),
        paid: Number(p.amount_paid),
        owed: Number(p.amount) - Number(p.amount_paid),
        status: p.status,
        paymentId: p.id,
        dueDate: p.due_date,
        discountAmount: 0,
        discountName: null,
        isVirtual: false,
      });
    }

    return entries;
  };

  const allEntries = buildDebtorEntries();

  // Month filter
  const monthFiltered = showAllMonths
    ? allEntries
    : allEntries.filter((e) => e.paymentType === 'one_time' || e.monthKey === monthKey);

  // Office filter
  const officeStudentIds = officeFilter === 'all' ? null : new Set(students.filter((s) => s.office_id === officeFilter).map((s) => s.id));
  const officeFiltered = officeStudentIds ? monthFiltered.filter((e) => officeStudentIds.has(e.student.id)) : monthFiltered;

  // Type filter
  const typeFiltered = typeFilter === 'all' ? officeFiltered : officeFiltered.filter((e) => e.paymentType === typeFilter);

  // Search
  const filtered = typeFiltered.filter((e) => {
    const name = `${e.student.first_name} ${e.student.last_name}`;
    return !search || name.toLowerCase().includes(search.toLowerCase()) || (e.course?.name ?? '').toLowerCase().includes(search.toLowerCase());
  });

  // Summary
  const totalDebt = filtered.reduce((sum, e) => sum + e.owed, 0);
  const overdueCount = filtered.filter((e) => e.status === 'overdue').length;
  const pendingCount = filtered.filter((e) => e.status === 'pending').length;
  const partialCount = filtered.filter((e) => e.status === 'partial').length;

  // Group by student
  const byStudent = new Map<string, DebtorEntry[]>();
  for (const e of filtered) {
    const key = e.student.id;
    if (!byStudent.has(key)) byStudent.set(key, []);
    byStudent.get(key)!.push(e);
  }

  const openPayModal = (e: DebtorEntry) => {
    setPayModal(e);
    setPayAmount(String(e.owed));
    setPayMethod(settings?.payment_methods[0] ?? 'cash');
  };

  const handlePayment = async () => {
    if (!payModal) return;
    setSaving(true);
    const amount = parseFloat(payAmount) || 0;
    const total = payModal.billed;
    const newPaid = payModal.paid + amount;
    let status: PaymentStatus = 'pending';
    if (newPaid >= total) status = 'paid';
    else if (newPaid > 0) status = 'partial';

    if (payModal.isVirtual) {
      const { data, error } = await supabase.from('payments').insert({
        student_id: payModal.student.id,
        course_id: payModal.course?.id ?? payModal.enrollment.course_id,
        amount: total,
        amount_paid: newPaid,
        billing_month: `${payModal.monthKey}-01`,
        due_date: payModal.dueDate,
        status,
        payment_type: 'monthly',
        payment_method: payMethod,
        paid_at: status === 'paid' ? new Date().toISOString() : null,
        organization_id: organization?.id,
      }).select().single();

      if (!error && data) {
        await logAction({
          entity_type: 'payment',
          entity_id: data.id,
          entity_name: `${payModal.student.first_name} ${payModal.student.last_name}`,
          action: 'payment_recorded',
          description: `Payment of ${formatCurrency(amount)} recorded for ${payModal.student.first_name} ${payModal.student.last_name} (${payModal.course?.name}) — ${formatMonth(payModal.monthKey)}`,
        });
      }
    } else {
      await supabase.from('payments').update({
        amount_paid: newPaid,
        status,
        payment_method: payMethod,
        paid_at: status === 'paid' ? new Date().toISOString() : null,
      }).eq('id', payModal.paymentId!);

      await logAction({
        entity_type: 'payment',
        entity_id: payModal.paymentId!,
        entity_name: `${payModal.student.first_name} ${payModal.student.last_name}`,
        action: 'payment_recorded',
        description: `Payment of ${formatCurrency(amount)} recorded for ${payModal.student.first_name} ${payModal.student.last_name} (${payModal.course?.name})`,
      });
    }

    setSaving(false);
    setPayModal(null);
    fetchData();
  };

  const handleMarkPaid = async (e: DebtorEntry) => {
    if (e.isVirtual) {
      const { data, error } = await supabase.from('payments').insert({
        student_id: e.student.id,
        course_id: e.course?.id ?? e.enrollment.course_id,
        amount: e.billed,
        amount_paid: e.billed,
        billing_month: `${e.monthKey}-01`,
        due_date: e.dueDate,
        status: 'paid' as PaymentStatus,
        payment_type: 'monthly',
        payment_method: 'cash',
        paid_at: new Date().toISOString(),
        organization_id: organization?.id,
      }).select().single();

      if (!error && data) {
        await logAction({
          entity_type: 'payment',
          entity_id: data.id,
          entity_name: `${e.student.first_name} ${e.student.last_name}`,
          action: 'marked_paid',
          description: `Payment marked as fully paid for ${e.student.first_name} ${e.student.last_name} (${e.course?.name}) — ${formatMonth(e.monthKey)}`,
        });
      }
    } else {
      await supabase.from('payments').update({
        amount_paid: e.billed,
        status: 'paid' as PaymentStatus,
        paid_at: new Date().toISOString(),
        payment_method: 'cash',
      }).eq('id', e.paymentId!);

      await logAction({
        entity_type: 'payment',
        entity_id: e.paymentId!,
        entity_name: `${e.student.first_name} ${e.student.last_name}`,
        action: 'marked_paid',
        description: `Payment marked as fully paid for ${e.student.first_name} ${e.student.last_name} (${e.course?.name})`,
      });
    }
    fetchData();
  };

  if (loading) return <Spinner />;

  return (
    <div>
      <PageHeader title="Debtors" subtitle="Students with outstanding payments — see at a glance who hasn't paid." />

      {/* Month selector + filters */}
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="flex items-center gap-3">
          <button
            onClick={() => { setShowAllMonths(!showAllMonths); }}
            className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${showAllMonths ? 'border-sky-500 bg-sky-50 text-sky-700' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}
          >
            <Layers size={16} className="mr-1.5 inline" />
            {showAllMonths ? 'Showing All Months' : 'Show All Months'}
          </button>
          {!showAllMonths && (
            <>
              <button onClick={() => changeMonth(-1)} className="rounded-lg border border-slate-300 p-2 text-slate-600 transition hover:bg-slate-50"><ChevronLeft size={18} /></button>
              <div className="min-w-[160px] text-center"><span className="text-base font-semibold text-slate-900">{getMonthLabel(monthDate)}</span></div>
              <button onClick={() => changeMonth(1)} className="rounded-lg border border-slate-300 p-2 text-slate-600 transition hover:bg-slate-50"><ChevronRight size={18} /></button>
            </>
          )}
        </div>
        {!showAllMonths && <span className="text-xs text-slate-400">(monthly debts filter by month; one-time debts always show)</span>}
      </div>

      {/* Summary cards */}
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <TrendingDown size={18} className="text-rose-600" />
            <span className="text-sm font-medium text-rose-600">Total Debt</span>
          </div>
          <p className="mt-2 text-2xl font-bold text-rose-700">{formatCurrency(totalDebt)}</p>
          <p className="mt-1 text-xs text-rose-400">{filtered.length} unpaid records</p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <AlertTriangle size={18} className="text-amber-600" />
            <span className="text-sm font-medium text-amber-600">Pending</span>
          </div>
          <p className="mt-2 text-2xl font-bold text-amber-700">{pendingCount}</p>
          <p className="mt-1 text-xs text-amber-400">Not yet paid</p>
        </div>
        <div className="rounded-2xl border border-orange-200 bg-orange-50/40 p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <Wallet size={18} className="text-orange-600" />
            <span className="text-sm font-medium text-orange-600">Partial</span>
          </div>
          <p className="mt-2 text-2xl font-bold text-orange-700">{partialCount}</p>
          <p className="mt-1 text-xs text-orange-400">Partially paid</p>
        </div>
        <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <AlertTriangle size={18} className="text-rose-600" />
            <span className="text-sm font-medium text-rose-600">Overdue</span>
          </div>
          <p className="mt-2 text-2xl font-bold text-rose-700">{overdueCount}</p>
          <p className="mt-1 text-xs text-rose-400">Past due date</p>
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
        <select value={officeFilter} onChange={(e) => setOfficeFilter(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500">
          <option value="all">All Offices</option>
          {offices.map((o) => (
            <option key={o.id} value={o.id}>{o.name}</option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {filtered.length === 0 ? (
          <EmptyState icon={<CheckCircle size={32} />} title="No debtors" description="All payments are settled for this period. Everything is on track." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-6 py-3">Student</th>
                  <th className="px-6 py-3">Group</th>
                  <th className="px-6 py-3">Type</th>
                  <th className="px-6 py-3">Fee</th>
                  <th className="px-6 py-3">Discount</th>
                  <th className="px-6 py-3">Billed</th>
                  <th className="px-6 py-3">Paid</th>
                  <th className="px-6 py-3">Owed</th>
                  <th className="px-6 py-3">Due Date</th>
                  <th className="px-6 py-3">Status</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((e) => (
                  <tr key={e.key} className={`transition hover:bg-slate-50/50 ${e.status === 'overdue' ? 'bg-rose-50/30' : ''}`}>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-200 text-xs font-semibold text-slate-600">
                          {e.student.first_name?.[0]}{e.student.last_name?.[0]}
                        </div>
                        <span className="font-medium text-slate-900">{e.student.first_name} {e.student.last_name}</span>
                        {e.isVirtual && <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500" title="No payment record exists yet — this month is automatically detected as unpaid">auto</span>}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-600">{e.course?.name ?? '—'}</td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${e.paymentType === 'one_time' ? 'bg-violet-50 text-violet-700' : 'bg-sky-50 text-sky-700'}`}>
                        {e.paymentType === 'one_time' ? 'One-Time' : 'Monthly'}
                      </span>
                      {e.paymentType === 'monthly' && <span className="ml-1 text-xs text-slate-400">{formatMonth(e.monthKey)}</span>}
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-600">{formatCurrency(e.baseFee)}</td>
                    <td className="px-6 py-4 text-sm">
                      {e.discountAmount > 0 ? (
                        <span className="text-amber-600" title={e.discountName ?? undefined}>-{formatCurrency(e.discountAmount)}</span>
                      ) : <span className="text-slate-400">—</span>}
                    </td>
                    <td className="px-6 py-4 text-sm font-medium text-slate-900">{formatCurrency(e.billed)}</td>
                    <td className="px-6 py-4 text-sm text-emerald-600">{formatCurrency(e.paid)}</td>
                    <td className="px-6 py-4 text-sm font-bold text-rose-600">{formatCurrency(e.owed)}</td>
                    <td className="px-6 py-4 text-sm text-slate-500">{formatDate(e.dueDate)}</td>
                    <td className="px-6 py-4"><Badge status={e.status} /></td>
                    <td className="px-6 py-4">
                      <div className="flex justify-end gap-2">
                        <Button size="sm" variant="ghost" onClick={() => setMonthsModalStudent(e.student)} title="View month-by-month payment data">
                          <Calendar size={14} /> Months
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => openPayModal(e)}>Record Payment</Button>
                        <button onClick={() => handleMarkPaid(e)} className="rounded-lg p-2 text-slate-400 transition hover:bg-emerald-50 hover:text-emerald-600" title="Mark as fully paid">
                          <CheckCircle size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-200 bg-slate-50">
                  <td colSpan={7} className="px-6 py-3 text-sm font-semibold text-slate-700">Total Outstanding</td>
                  <td className="px-6 py-3 text-sm font-bold text-rose-600">{formatCurrency(totalDebt)}</td>
                  <td colSpan={3}></td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Record Payment Modal */}
      <Modal open={!!payModal} onClose={() => setPayModal(null)} title="Record Payment" size="sm">
        {payModal && (
          <div className="space-y-4">
            <div className="rounded-lg bg-slate-50 p-4">
              <p className="text-sm text-slate-500">
                <span className="font-medium text-slate-900">{payModal.student.first_name} {payModal.student.last_name}</span>
                {' — '}
                {payModal.course?.name}
                {payModal.paymentType === 'monthly' && ` — ${formatMonth(payModal.monthKey)}`}
              </p>
              {payModal.isVirtual && (
                <p className="mt-1 text-xs text-slate-400">This is an auto-detected unpaid month. Recording a payment will create a new record.</p>
              )}
              <div className="mt-2 flex justify-between text-sm">
                <span className="text-slate-500">Total Billed</span>
                <span className="font-medium text-slate-900">{formatCurrency(payModal.billed)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-slate-500">Already Paid</span>
                <span className="font-medium text-emerald-600">{formatCurrency(payModal.paid)}</span>
              </div>
              <div className="mt-2 flex justify-between border-t border-slate-200 pt-2 text-sm">
                <span className="text-slate-500">Remaining</span>
                <span className="font-bold text-rose-600">{formatCurrency(payModal.owed)}</span>
              </div>
            </div>
            <Input label="Payment Amount (so'm)" type="number" step="1" min={0} value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
            <Select label="Payment Method" value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
              {settings?.payment_methods.map((m) => (
                <option key={m} value={m}>{m.charAt(0).toUpperCase() + m.slice(1)}</option>
              ))}
            </Select>
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="secondary" onClick={() => setPayModal(null)}>Cancel</Button>
              <Button onClick={handlePayment} disabled={saving}>{saving ? 'Saving...' : 'Record Payment'}</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* View Months Modal */}
      <Modal open={!!monthsModalStudent} onClose={() => setMonthsModalStudent(null)} title="Payment Months" size="xl">
        {monthsModalStudent && (() => {
          const studentEnrollments = enrollments.filter((e) => e.student_id === monthsModalStudent.id);
          const studentPayments = payments.filter((p) => p.student_id === monthsModalStudent.id);
          return (
            <div className="space-y-6">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-sky-100 text-sm font-bold text-sky-700">
                  {monthsModalStudent.first_name[0]}{monthsModalStudent.last_name[0]}
                </div>
                <div>
                  <p className="font-semibold text-slate-900">{monthsModalStudent.first_name} {monthsModalStudent.last_name}</p>
                  <p className="text-sm text-slate-500">{studentEnrollments.length} active group{studentEnrollments.length !== 1 ? 's' : ''}</p>
                </div>
              </div>
              {studentEnrollments.length === 0 ? (
                <p className="text-sm text-slate-400">No active group enrollments.</p>
              ) : (
                studentEnrollments.map((e) => {
                  const course = e.course;
                  if (!course) return null;
                  const studentDiscountsForEnrollment = allDiscounts.filter((sd) => sd.student_id === e.student_id && sd.course_id === e.course_id);
                  const entries = buildPaymentTimeline(e, course, studentPayments, currentMonthKey, studentDiscountsForEnrollment);
                  const hasEndDate = !!course.end_date;
                  return (
                    <div key={e.id} className="rounded-xl border border-slate-200 p-4">
                      <div className="mb-3 flex items-center justify-between">
                        <div>
                          <h4 className="text-sm font-semibold text-slate-900">{course.name}</h4>
                          <p className="text-xs text-slate-500">
                            {formatCurrency(Number(e.individual_monthly_fee || course.monthly_fee))}/mo
                            {course.end_date ? ` — Ends ${formatDate(course.end_date)}` : ' — No end date'}
                          </p>
                        </div>
                        {course.level && <Badge status={course.level} />}
                      </div>
                      {entries.length === 0 ? (
                        <p className="text-sm text-slate-400">No months to display yet.</p>
                      ) : (
                        <PaymentTimeline entries={entries} courseName={course.name} courseFee={Number(e.individual_monthly_fee || course.monthly_fee)} hasEndDate={hasEndDate} />
                      )}
                    </div>
                  );
                })
              )}
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}
