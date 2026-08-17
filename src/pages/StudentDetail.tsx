import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { formatCurrency, formatDate, formatDateTime, formatMonth, getMonthKey } from '@/lib/format';
import { logAction } from '@/lib/logger';
import { useAuth } from '@/lib/auth';
import { Button, Badge, Spinner, EmptyState, Modal, Select, Input } from '@/components/ui';
import { PaymentTimeline } from '@/components/PaymentTimeline';
import { buildPaymentTimeline } from '@/lib/paymentTimeline';
import { ArrowLeft, Wallet, BookOpen, History, UserPlus, Trash2, Pencil, User, Plus, CheckCircle, Calendar, ChevronDown } from 'lucide-react';
import type { Student, Course, Enrollment, Payment, ActionLog, StudentStatus, PaymentStatus, PaymentType, Settings as SettingsType, StudentDiscount } from '@/types/database';

interface StudentDetailProps {
  studentId: string;
  onBack: () => void;
  onEdit: (s: Student) => void;
}

export function StudentDetail({ studentId, onBack, onEdit }: StudentDetailProps) {
  const { organization } = useAuth();
  const [student, setStudent] = useState<Student | null>(null);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [logs, setLogs] = useState<ActionLog[]>([]);
  const [allCourses, setAllCourses] = useState<Course[]>([]);
  const [settings, setSettings] = useState<SettingsType | null>(null);
  const [studentDiscounts, setStudentDiscounts] = useState<StudentDiscount[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'groups' | 'payments' | 'months' | 'logs'>('groups');
  const [addGroupOpen, setAddGroupOpen] = useState(false);
  const [selectedCourse, setSelectedCourse] = useState('');
  const [saving, setSaving] = useState(false);

  // Payment modal
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payForm, setPayForm] = useState({
    course_id: '',
    amount: 0,
    amount_paid: 0,
    billing_month: '',
    due_date: '',
    status: 'pending' as PaymentStatus,
    payment_type: 'monthly' as PaymentType,
    payment_method: 'cash',
    notes: '',
  });
  const [payError, setPayError] = useState<string | null>(null);

  // Record payment on existing record
  const [recordPayModal, setRecordPayModal] = useState<Payment | null>(null);
  const [recordAmount, setRecordAmount] = useState('');
  const [recordMethod, setRecordMethod] = useState('cash');

  // Accordion state for Payment Months tab
  const [openAccordions, setOpenAccordions] = useState<Set<string>>(new Set());

  const fetchAll = async () => {
    setLoading(true);
    const [studentRes, enrollmentsRes, paymentsRes, logsRes, coursesRes, settingsRes, discountsRes] = await Promise.all([
      supabase.from('students').select('*, office:offices(*)').eq('organization_id', organization?.id).eq('id', studentId).maybeSingle(),
      supabase.from('enrollments').select('*, course:courses(*)').eq('organization_id', organization?.id).eq('student_id', studentId).order('enrollment_date', { ascending: false }),
      supabase.from('payments').select('*, course:courses(*)').eq('organization_id', organization?.id).eq('student_id', studentId).order('billing_month', { ascending: false }),
      supabase.from('action_logs').select('*').eq('organization_id', organization?.id).eq('entity_type', 'student').eq('entity_id', studentId).order('created_at', { ascending: false }),
      supabase.from('courses').select('*').eq('organization_id', organization?.id).eq('is_active', true),
      supabase.from('settings').select('*').eq('organization_id', organization?.id).maybeSingle(),
      supabase.from('student_discounts').select('*, discount:discounts(*)').eq('organization_id', organization?.id).eq('student_id', studentId),
    ]);
    setStudent(studentRes.data as Student | null);
    setEnrollments((enrollmentsRes.data ?? []) as Enrollment[]);
    setPayments((paymentsRes.data ?? []) as Payment[]);
    setLogs((logsRes.data ?? []) as ActionLog[]);
    setAllCourses((coursesRes.data ?? []) as Course[]);
    setSettings(settingsRes.data as SettingsType | null);
    setStudentDiscounts((discountsRes.data ?? []) as StudentDiscount[]);
    setLoading(false);
  };

  useEffect(() => {
    fetchAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentId]);

  const enrolledCourseIds = new Set(enrollments.map((e) => e.course_id));
  const availableCourses = allCourses.filter((c) => !enrolledCourseIds.has(c.id));

  const handleEnroll = async () => {
    if (!selectedCourse || !student) return;
    setSaving(true);
    const course = allCourses.find((c) => c.id === selectedCourse);
    await supabase.from('enrollments').insert({
      student_id: studentId,
      course_id: selectedCourse,
      enrollment_date: new Date().toISOString().slice(0, 10),
      status: 'active',
      individual_monthly_fee: Number(course?.monthly_fee ?? 0),
      organization_id: organization?.id,
    });
    await logAction({
      entity_type: 'enrollment',
      entity_id: studentId,
      entity_name: `${student.first_name} ${student.last_name}`,
      action: 'enrolled',
      description: `${student.first_name} ${student.last_name} enrolled in "${course?.name ?? 'course'}"`,
    });
    setSaving(false);
    setSelectedCourse('');
    setAddGroupOpen(false);
    fetchAll();
  };

  const handleWithdraw = async (enrollment: Enrollment) => {
    if (!confirm('Remove this student from the group?')) return;
    await supabase.from('enrollments').update({ status: 'withdrawn' }).eq('id', enrollment.id);
    if (student) {
      await logAction({
        entity_type: 'enrollment',
        entity_id: studentId,
        entity_name: `${student.first_name} ${student.last_name}`,
        action: 'withdrawn',
        description: `${student.first_name} ${student.last_name} withdrawn from "${enrollment.course?.name ?? 'course'}"`,
      });
    }
    fetchAll();
  };

  const openAddPayment = () => {
    const now = new Date();
    const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    setPayForm({
      course_id: '',
      amount: 0,
      amount_paid: 0,
      billing_month: monthKey,
      due_date: '',
      status: 'pending',
      payment_type: 'monthly',
      payment_method: settings?.payment_methods[0] ?? 'cash',
      notes: '',
    });
    setPayError(null);
    setPayModalOpen(true);
  };

  const handleAddPayment = async () => {
    if (!student) return;
    if (!payForm.course_id) {
      setPayError('Please select a group.');
      return;
    }
    setSaving(true);
    setPayError(null);
    const payload = {
      student_id: studentId,
      course_id: payForm.course_id,
      amount: payForm.amount,
      amount_paid: payForm.amount_paid,
      billing_month: `${payForm.billing_month}-01`,
      due_date: payForm.due_date || null,
      status: payForm.status,
      payment_type: payForm.payment_type,
      payment_method: payForm.payment_method || null,
      notes: payForm.notes || null,
      paid_at: payForm.status === 'paid' ? new Date().toISOString() : null,
      organization_id: organization?.id,
    };
    const { data, error } = await supabase.from('payments').insert(payload).select().single();
    if (error) {
      setPayError(error.message);
      setSaving(false);
      return;
    }
    const course = allCourses.find((c) => c.id === payForm.course_id);
    await logAction({
      entity_type: 'payment',
      entity_id: data.id,
      entity_name: `${student.first_name} ${student.last_name}`,
      action: 'created',
      description: `${payForm.payment_type === 'one_time' ? 'One-time' : 'Monthly'} payment of ${formatCurrency(payForm.amount)} added for ${student.first_name} ${student.last_name} (${course?.name})`,
    });
    setSaving(false);
    setPayModalOpen(false);
    fetchAll();
  };

  const openRecordPay = (p: Payment) => {
    setRecordPayModal(p);
    setRecordAmount((Number(p.amount) - Number(p.amount_paid)).toString());
    setRecordMethod(settings?.payment_methods[0] ?? 'cash');
  };

  const handleRecordPay = async () => {
    if (!recordPayModal || !student) return;
    setSaving(true);
    const amount = parseFloat(recordAmount) || 0;
    const newPaid = Number(recordPayModal.amount_paid) + amount;
    const total = Number(recordPayModal.amount);
    let status: PaymentStatus = 'pending';
    if (newPaid >= total) status = 'paid';
    else if (newPaid > 0) status = 'partial';

    await supabase.from('payments').update({
      amount_paid: newPaid,
      status,
      payment_method: recordMethod,
      paid_at: status === 'paid' ? new Date().toISOString() : recordPayModal.paid_at,
    }).eq('id', recordPayModal.id);

    await logAction({
      entity_type: 'payment',
      entity_id: recordPayModal.id,
      entity_name: `${student.first_name} ${student.last_name}`,
      action: 'payment_recorded',
      description: `Payment of ${formatCurrency(amount)} recorded for ${student.first_name} ${student.last_name} (${recordPayModal.course?.name})`,
    });

    setSaving(false);
    setRecordPayModal(null);
    fetchAll();
  };

  const handleMarkPaid = async (p: Payment) => {
    if (!student) return;
    await supabase.from('payments').update({
      amount_paid: Number(p.amount),
      status: 'paid' as PaymentStatus,
      paid_at: new Date().toISOString(),
      payment_method: p.payment_method ?? 'cash',
    }).eq('id', p.id);
    await logAction({
      entity_type: 'payment',
      entity_id: p.id,
      entity_name: `${student.first_name} ${student.last_name}`,
      action: 'marked_paid',
      description: `Payment marked as fully paid for ${student.first_name} ${student.last_name} (${p.course?.name})`,
    });
    fetchAll();
  };

  useEffect(() => {
    // Open the latest (first in descending order) enrollment's accordion by default
    if (enrollments.length > 0) {
      setOpenAccordions(new Set([enrollments[0].id]));
    }
  }, [enrollments.length]);

  const toggleAccordion = (id: string) => {
    setOpenAccordions((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (loading) return <Spinner />;
  if (!student) return <EmptyState icon={<User size={32} />} title="Student not found" description="This student may have been removed." />;

  const activeEnrollments = enrollments.filter((e) => e.status === 'active');
  const totalPaid = payments.reduce((sum, p) => sum + Number(p.amount_paid), 0);
  const totalDue = payments.reduce((sum, p) => sum + Number(p.amount), 0);
  const outstanding = totalDue - totalPaid;
  const unpaidCount = payments.filter((p) => p.status !== 'paid').length;

  const currentMonthKey = getMonthKey(new Date());

  const tabs = [
    { key: 'groups' as const, label: 'Groups', icon: <BookOpen size={16} />, count: activeEnrollments.length },
    { key: 'months' as const, label: 'Payment Months', icon: <Calendar size={16} />, count: activeEnrollments.length },
    { key: 'payments' as const, label: 'Payment History', icon: <Wallet size={16} />, count: payments.length },
    { key: 'logs' as const, label: 'Activity Logs', icon: <History size={16} />, count: logs.length },
  ];

  return (
    <div>
      <button onClick={onBack} className="mb-4 flex items-center gap-2 text-sm text-slate-500 transition hover:text-slate-900">
        <ArrowLeft size={16} /> Back to Students
      </button>

      {/* Profile header */}
      <div className="mb-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-sky-100 text-xl font-bold text-sky-700">
              {student.first_name[0]}{student.last_name[0]}
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">{student.first_name} {student.last_name}</h1>
              <div className="mt-1 flex items-center gap-2">
                <Badge status={student.status} />
                <span className="text-sm text-slate-400">Joined {formatDate(student.created_at)}</span>
              </div>
            </div>
          </div>
          <Button variant="secondary" onClick={() => onEdit(student)}>
            <Pencil size={16} /> Edit Profile
          </Button>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <InfoItem label="Email" value={student.email} />
          <InfoItem label="Phone" value={student.phone} />
          <InfoItem label="Date of Birth" value={formatDate(student.date_of_birth)} />
          <InfoItem label="Gender" value={student.gender ? student.gender.charAt(0).toUpperCase() + student.gender.slice(1) : null} />
          <InfoItem label="Guardian" value={student.guardian_name} />
          <InfoItem label="Guardian Phone" value={student.guardian_phone} />
          <InfoItem label="Address" value={student.address} />
          <InfoItem label="Subjects" value={student.subjects && student.subjects.length > 0 ? student.subjects.join(', ') : null} />
          <InfoItem label="Office" value={student.office?.name ?? null} />
        </div>

        <div className="mt-6 grid grid-cols-3 gap-3 border-t border-slate-100 pt-4">
          <div>
            <p className="text-xs text-slate-400">Total Billed</p>
            <p className="mt-1 text-lg font-bold text-slate-900">{formatCurrency(totalDue)}</p>
          </div>
          <div>
            <p className="text-xs text-slate-400">Total Paid</p>
            <p className="mt-1 text-lg font-bold text-emerald-600">{formatCurrency(totalPaid)}</p>
          </div>
          <div>
            <p className="text-xs text-slate-400">Outstanding</p>
            <p className="mt-1 text-lg font-bold text-rose-600">{formatCurrency(outstanding)}</p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="mb-4 flex gap-1 border-b border-slate-200">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
              tab === t.key ? 'border-sky-600 text-sky-700' : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            {t.icon}
            {t.label}
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">{t.count}</span>
          </button>
        ))}
      </div>

      {/* Groups tab */}
      {tab === 'groups' && (
        <div>
          <div className="mb-3 flex justify-end">
            <Button size="sm" onClick={() => setAddGroupOpen(true)} disabled={availableCourses.length === 0}>
              <UserPlus size={16} /> Add to Group
            </Button>
          </div>
          {enrollments.length === 0 ? (
            <EmptyState icon={<BookOpen size={32} />} title="No group enrollments" description="Add this student to a group to start tracking their tuition." />
          ) : (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-6 py-3">Group</th>
                    <th className="px-6 py-3">Subject</th>
                    <th className="px-6 py-3">Monthly Fee</th>
                    <th className="px-6 py-3">Enrolled</th>
                    <th className="px-6 py-3">Status</th>
                    <th className="px-6 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {enrollments.map((e) => (
                    <tr key={e.id} className="transition hover:bg-slate-50/50">
                      <td className="px-6 py-4 font-medium text-slate-900">{e.course?.name ?? '—'}</td>
                      <td className="px-6 py-4">{e.course?.subject ? <Badge status="active" label={e.course.subject} /> : '—'}</td>
                      <td className="px-6 py-4 text-sm text-slate-600">{formatCurrency(Number(e.individual_monthly_fee || e.course?.monthly_fee || 0))}</td>
                      <td className="px-6 py-4 text-sm text-slate-500">{formatDate(e.enrollment_date)}</td>
                      <td className="px-6 py-4"><Badge status={e.status} /></td>
                      <td className="px-6 py-4 text-right">
                        {e.status === 'active' && (
                          <button onClick={() => handleWithdraw(e)} className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600" title="Remove from group">
                            <Trash2 size={16} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Payments tab */}
      {tab === 'payments' && (
        <div>
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              {unpaidCount > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-rose-50 px-3 py-1.5 text-sm font-medium text-rose-700">
                  <Wallet size={14} /> {unpaidCount} unpaid
                </span>
              )}
            </div>
            <Button size="sm" onClick={openAddPayment}><Plus size={16} /> Add Payment</Button>
          </div>
          {payments.length === 0 ? (
            <EmptyState icon={<Wallet size={32} />} title="No payment records" description="Click 'Add Payment' to create a payment record for this student." />
          ) : (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-6 py-3">Month / Date</th>
                    <th className="px-6 py-3">Group</th>
                    <th className="px-6 py-3">Type</th>
                    <th className="px-6 py-3">Billed</th>
                    <th className="px-6 py-3">Paid</th>
                    <th className="px-6 py-3">Owed</th>
                    <th className="px-6 py-3">Method</th>
                    <th className="px-6 py-3">Status</th>
                    <th className="px-6 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payments.map((p) => {
                    const owed = Number(p.amount) - Number(p.amount_paid);
                    return (
                      <tr key={p.id} className={`transition hover:bg-slate-50/50 ${p.status === 'overdue' ? 'bg-rose-50/30' : ''}`}>
                        <td className="px-6 py-4 text-sm text-slate-700">
                          {p.payment_type === 'monthly' ? formatMonth(p.billing_month.slice(0, 7)) : formatDate(p.billing_month)}
                        </td>
                        <td className="px-6 py-4 text-sm text-slate-600">{p.course?.name ?? '—'}</td>
                        <td className="px-6 py-4">
                          <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${p.payment_type === 'one_time' ? 'bg-violet-50 text-violet-700' : 'bg-sky-50 text-sky-700'}`}>
                            {p.payment_type === 'one_time' ? 'One-Time' : 'Monthly'}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-sm font-medium text-slate-900">{formatCurrency(Number(p.amount))}</td>
                        <td className="px-6 py-4 text-sm text-emerald-600">{formatCurrency(Number(p.amount_paid))}</td>
                        <td className={`px-6 py-4 text-sm font-bold ${owed > 0 ? 'text-rose-600' : 'text-slate-400'}`}>{formatCurrency(owed)}</td>
                        <td className="px-6 py-4 text-sm capitalize text-slate-500">{p.payment_method ?? '—'}</td>
                        <td className="px-6 py-4"><Badge status={p.status} /></td>
                        <td className="px-6 py-4">
                          <div className="flex justify-end gap-1">
                            {p.status !== 'paid' && (
                              <>
                                <Button size="sm" variant="secondary" onClick={() => openRecordPay(p)}>Pay</Button>
                                <button onClick={() => handleMarkPaid(p)} className="rounded-lg p-2 text-slate-400 transition hover:bg-emerald-50 hover:text-emerald-600" title="Mark as fully paid">
                                  <CheckCircle size={16} />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t border-slate-200 bg-slate-50">
                    <td colSpan={3} className="px-6 py-3 text-sm font-semibold text-slate-700">Totals</td>
                    <td className="px-6 py-3 text-sm font-bold text-slate-900">{formatCurrency(totalDue)}</td>
                    <td className="px-6 py-3 text-sm font-bold text-emerald-600">{formatCurrency(totalPaid)}</td>
                    <td className="px-6 py-3 text-sm font-bold text-rose-600">{formatCurrency(outstanding)}</td>
                    <td colSpan={3}></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Payment Months tab */}
      {tab === 'months' && (
        <div>
          {activeEnrollments.length === 0 ? (
            <EmptyState icon={<Calendar size={32} />} title="No active groups" description="Enroll this student in a group to see their month-by-month payment timeline." />
          ) : (
            <div className="space-y-3">
              {/* enrollments are already ordered by enrollment_date desc — latest first */}
              {activeEnrollments.map((e) => {
                const course = e.course;
                if (!course) return null;
                const entries = buildPaymentTimeline(e, course, payments, currentMonthKey, studentDiscounts);
                const hasEndDate = !!course.end_date;
                const isOpen = openAccordions.has(e.id);
                return (
                  <div key={e.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                    <button
                      onClick={() => toggleAccordion(e.id)}
                      className="flex w-full items-center justify-between px-5 py-4 text-left transition hover:bg-slate-50"
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
                          <BookOpen size={18} />
                        </div>
                        <div>
                          <h3 className="text-base font-semibold text-slate-900">{course.name}</h3>
                          <p className="mt-0.5 text-sm text-slate-500">
                            {formatCurrency(Number(e.individual_monthly_fee || course.monthly_fee))}/mo
                            {course.start_date && ` — Started ${formatDate(course.start_date)}`}
                            {course.end_date ? ` — Ends ${formatDate(course.end_date)}` : ' — No end date'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {course.level && <Badge status={course.level} />}
                        <ChevronDown
                          size={20}
                          className={`text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                        />
                      </div>
                    </button>
                    {isOpen && (
                      <div className="border-t border-slate-100 p-5">
                        {entries.length === 0 ? (
                          <p className="text-sm text-slate-400">No months to display yet.</p>
                        ) : (
                          <PaymentTimeline entries={entries} courseName={course.name} courseFee={Number(e.individual_monthly_fee || course.monthly_fee)} hasEndDate={hasEndDate} />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Logs tab */}
      {tab === 'logs' && (
        <div>
          {logs.length === 0 ? (
            <EmptyState icon={<History size={32} />} title="No activity yet" description="Actions related to this student will be logged here." />
          ) : (
            <div className="space-y-2">
              {logs.map((log) => (
                <div key={log.id} className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                    <History size={16} />
                  </div>
                  <div className="flex-1">
                    <p className="text-sm text-slate-900">{log.description}</p>
                    <p className="mt-0.5 text-xs text-slate-400">{formatDateTime(log.created_at)}</p>
                  </div>
                  <Badge status="active" label={log.action} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Add to group modal */}
      <Modal open={addGroupOpen} onClose={() => setAddGroupOpen(false)} title="Add to Group" size="sm">
        <div className="space-y-4">
          <Select label="Select Group" value={selectedCourse} onChange={(e) => setSelectedCourse(e.target.value)}>
            <option value="">Choose a group...</option>
            {availableCourses.map((c) => (
              <option key={c.id} value={c.id}>{c.name} — {formatCurrency(Number(c.monthly_fee))}/mo</option>
            ))}
          </Select>
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setAddGroupOpen(false)}>Cancel</Button>
            <Button onClick={handleEnroll} disabled={saving || !selectedCourse}>{saving ? 'Adding...' : 'Enroll'}</Button>
          </div>
        </div>
      </Modal>

      {/* Add payment modal */}
      <Modal open={payModalOpen} onClose={() => setPayModalOpen(false)} title="Add Payment" size="md">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Select label="Payment Type" value={payForm.payment_type} onChange={(e) => setPayForm({ ...payForm, payment_type: e.target.value as PaymentType })}>
              <option value="monthly">Monthly</option>
              <option value="one_time">One-Time</option>
            </Select>
            <Select label="Group *" value={payForm.course_id} onChange={(e) => setPayForm({ ...payForm, course_id: e.target.value })}>
              <option value="">Select a group...</option>
              {enrollments.filter((e) => e.status === 'active').map((e) => (
                <option key={e.course_id} value={e.course_id}>{e.course?.name}</option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Input label="Amount (so'm) *" type="number" step="1" min={0} value={payForm.amount || ''} onChange={(e) => setPayForm({ ...payForm, amount: parseFloat(e.target.value) || 0 })} />
            <Input label="Amount Paid (so'm)" type="number" step="1" min={0} value={payForm.amount_paid || ''} onChange={(e) => setPayForm({ ...payForm, amount_paid: parseFloat(e.target.value) || 0 })} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            {payForm.payment_type === 'monthly' ? (
              <Input label="Billing Month *" type="month" value={payForm.billing_month} onChange={(e) => setPayForm({ ...payForm, billing_month: e.target.value })} />
            ) : (
              <Input label="Date *" type="date" value={payForm.billing_month} onChange={(e) => setPayForm({ ...payForm, billing_month: e.target.value })} />
            )}
            <Input label="Due Date" type="date" value={payForm.due_date} onChange={(e) => setPayForm({ ...payForm, due_date: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Select label="Status" value={payForm.status} onChange={(e) => setPayForm({ ...payForm, status: e.target.value as PaymentStatus })}>
              <option value="pending">Pending</option>
              <option value="partial">Partial</option>
              <option value="paid">Paid</option>
              <option value="overdue">Overdue</option>
            </Select>
            <Select label="Payment Method" value={payForm.payment_method} onChange={(e) => setPayForm({ ...payForm, payment_method: e.target.value })}>
              {settings?.payment_methods.map((m) => (
                <option key={m} value={m}>{m.charAt(0).toUpperCase() + m.slice(1)}</option>
              ))}
            </Select>
          </div>
          {payError && <p className="text-sm text-rose-600">{payError}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" onClick={() => setPayModalOpen(false)}>Cancel</Button>
            <Button onClick={handleAddPayment} disabled={saving}>{saving ? 'Saving...' : 'Add Payment'}</Button>
          </div>
        </div>
      </Modal>

      {/* Record payment on existing record */}
      <Modal open={!!recordPayModal} onClose={() => setRecordPayModal(null)} title="Record Payment" size="sm">
        {recordPayModal && (
          <div className="space-y-4">
            <div className="rounded-lg bg-slate-50 p-4">
              <p className="text-sm text-slate-500">{recordPayModal.course?.name}</p>
              <div className="mt-2 flex justify-between text-sm">
                <span className="text-slate-500">Total Billed</span>
                <span className="font-medium text-slate-900">{formatCurrency(Number(recordPayModal.amount))}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-slate-500">Already Paid</span>
                <span className="font-medium text-emerald-600">{formatCurrency(Number(recordPayModal.amount_paid))}</span>
              </div>
              <div className="mt-2 flex justify-between border-t border-slate-200 pt-2 text-sm">
                <span className="text-slate-500">Remaining</span>
                <span className="font-bold text-rose-600">{formatCurrency(Number(recordPayModal.amount) - Number(recordPayModal.amount_paid))}</span>
              </div>
            </div>
            <Input label="Payment Amount (so'm)" type="number" step="1" min={0} value={recordAmount} onChange={(e) => setRecordAmount(e.target.value)} />
            <Select label="Payment Method" value={recordMethod} onChange={(e) => setRecordMethod(e.target.value)}>
              {settings?.payment_methods.map((m) => (
                <option key={m} value={m}>{m.charAt(0).toUpperCase() + m.slice(1)}</option>
              ))}
            </Select>
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="secondary" onClick={() => setRecordPayModal(null)}>Cancel</Button>
              <Button onClick={handleRecordPay} disabled={saving}>{saving ? 'Saving...' : 'Record Payment'}</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function InfoItem({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <p className="text-xs font-medium text-slate-400">{label}</p>
      <p className="mt-0.5 text-sm text-slate-700">{value || '—'}</p>
    </div>
  );
}
