import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { formatCurrency, formatDate, formatDateTime, formatMonth, getMonthKey } from '@/lib/format';
import { logAction } from '@/lib/logger';
import { useAuth } from '@/lib/auth';
import { Button, Badge, Spinner, EmptyState, Modal, Select, Input } from '@/components/ui';
import { ArrowLeft, BookOpen, Users, UserPlus, Trash2, Pencil, Wallet, History, MoreVertical, DollarSign, Gift, X, Calendar, CheckCircle, XCircle } from 'lucide-react';
import { PaymentTimeline } from '@/components/PaymentTimeline';
import { buildPaymentTimeline } from '@/lib/paymentTimeline';
import type { Course, Enrollment, Student, Payment, ActionLog, Discount, StudentDiscount, DiscountApplyTo } from '@/types/database';

interface CourseDetailProps {
  courseId: string;
  onBack: () => void;
  onEdit: (c: Course) => void;
}

export function CourseDetail({ courseId, onBack, onEdit }: CourseDetailProps) {
  const { organization } = useAuth();
  const [course, setCourse] = useState<Course | null>(null);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [logs, setLogs] = useState<ActionLog[]>([]);
  const [allStudents, setAllStudents] = useState<Student[]>([]);
  const [discounts, setDiscounts] = useState<Discount[]>([]);
  const [studentDiscounts, setStudentDiscounts] = useState<StudentDiscount[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'students' | 'payments' | 'logs'>('students');
  const [addStudentOpen, setAddStudentOpen] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState('');
  const [saving, setSaving] = useState(false);

  // Action menu
  const [menuOpenFor, setMenuOpenFor] = useState<string | null>(null);

  // Change fee modal
  const [feeModalEnrollment, setFeeModalEnrollment] = useState<Enrollment | null>(null);
  const [feeValue, setFeeValue] = useState('');
  const [savingFee, setSavingFee] = useState(false);

  // Discount modal
  const [discountModalEnrollment, setDiscountModalEnrollment] = useState<Enrollment | null>(null);
  const [discountForm, setDiscountForm] = useState({
    discount_id: '',
    apply_to: 'all_months' as DiscountApplyTo,
    target_month: '',
  });
  const [savingDiscount, setSavingDiscount] = useState(false);
  const [discountError, setDiscountError] = useState<string | null>(null);

  // Timeline modal
  const [timelineEnrollment, setTimelineEnrollment] = useState<Enrollment | null>(null);

  const fetchAll = async () => {
    setLoading(true);
    const [courseRes, enrollmentsRes, paymentsRes, logsRes, studentsRes, discountsRes, studentDiscountsRes] = await Promise.all([
      supabase.from('courses').select('*, office:offices(*), teacher:teachers(*)').eq('organization_id', organization?.id).eq('id', courseId).maybeSingle(),
      supabase.from('enrollments').select('*, student:students(*)').eq('organization_id', organization?.id).eq('course_id', courseId).order('enrollment_date', { ascending: false }),
      supabase.from('payments').select('*, student:students(*)').eq('organization_id', organization?.id).eq('course_id', courseId).order('billing_month', { ascending: false }),
      supabase.from('action_logs').select('*').eq('organization_id', organization?.id).eq('entity_type', 'course').eq('entity_id', courseId).order('created_at', { ascending: false }),
      supabase.from('students').select('*').eq('organization_id', organization?.id).eq('status', 'active'),
      supabase.from('discounts').select('*').eq('organization_id', organization?.id).eq('is_active', true).order('name'),
      supabase.from('student_discounts').select('*, discount:discounts(*)').eq('organization_id', organization?.id).eq('course_id', courseId),
    ]);
    setCourse(courseRes.data as Course | null);
    setEnrollments((enrollmentsRes.data ?? []) as Enrollment[]);
    setPayments((paymentsRes.data ?? []) as Payment[]);
    setLogs((logsRes.data ?? []) as ActionLog[]);
    setAllStudents((studentsRes.data ?? []) as Student[]);
    setDiscounts(discountsRes.data ?? []);
    setStudentDiscounts((studentDiscountsRes.data ?? []) as StudentDiscount[]);
    setLoading(false);
  };

  useEffect(() => {
    fetchAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId]);

  const enrolledStudentIds = new Set(enrollments.filter((e) => e.status === 'active').map((e) => e.student_id));
  const availableStudents = allStudents.filter((s) => !enrolledStudentIds.has(s.id));
  const activeEnrollments = enrollments.filter((e) => e.status === 'active');
  const activeDiscounts = discounts.filter((d) => d.is_active);

  const handleEnroll = async () => {
    if (!selectedStudent || !course) return;
    setSaving(true);
    const student = allStudents.find((s) => s.id === selectedStudent);
    // Auto-set individual_monthly_fee from course fee
    await supabase.from('enrollments').insert({
      student_id: selectedStudent,
      course_id: courseId,
      enrollment_date: new Date().toISOString().slice(0, 10),
      status: 'active',
      individual_monthly_fee: Number(course.monthly_fee),
      organization_id: organization?.id,
    });
    await logAction({
      entity_type: 'enrollment',
      entity_id: courseId,
      entity_name: course.name,
      action: 'enrolled',
      description: `${student?.first_name ?? ''} ${student?.last_name ?? ''} added to "${course.name}" (fee: ${formatCurrency(Number(course.monthly_fee))}/mo)`,
    });
    setSaving(false);
    setSelectedStudent('');
    setAddStudentOpen(false);
    fetchAll();
  };

  const handleRemove = async (enrollment: Enrollment) => {
    if (!confirm('Remove this student from the group?')) return;
    await supabase.from('enrollments').update({ status: 'withdrawn' }).eq('id', enrollment.id);
    if (course) {
      await logAction({
        entity_type: 'enrollment',
        entity_id: courseId,
        entity_name: course.name,
        action: 'withdrawn',
        description: `${enrollment.student?.first_name ?? ''} ${enrollment.student?.last_name ?? ''} removed from "${course.name}"`,
      });
    }
    fetchAll();
  };

  const openChangeFee = (e: Enrollment) => {
    setFeeModalEnrollment(e);
    setFeeValue(String(Number(e.individual_monthly_fee)));
    setMenuOpenFor(null);
  };

  const handleSaveFee = async () => {
    if (!feeModalEnrollment || !course) return;
    setSavingFee(true);
    const newFee = parseFloat(feeValue) || 0;
    await supabase.from('enrollments').update({ individual_monthly_fee: newFee }).eq('id', feeModalEnrollment.id);
    await logAction({
      entity_type: 'enrollment',
      entity_id: courseId,
      entity_name: course.name,
      action: 'fee_changed',
      description: `Monthly fee for ${feeModalEnrollment.student?.first_name} ${feeModalEnrollment.student?.last_name} changed to ${formatCurrency(newFee)}`,
    });
    setSavingFee(false);
    setFeeModalEnrollment(null);
    fetchAll();
  };

  const openGiveDiscount = (e: Enrollment) => {
    setDiscountModalEnrollment(e);
    setDiscountForm({ discount_id: '', apply_to: 'all_months', target_month: '' });
    setDiscountError(null);
    setMenuOpenFor(null);
  };

  const handleSaveDiscount = async () => {
    if (!discountModalEnrollment || !course) return;
    if (!discountForm.discount_id) {
      setDiscountError('Please select a discount.');
      return;
    }
    setSavingDiscount(true);
    setDiscountError(null);
    const payload = {
      student_id: discountModalEnrollment.student_id,
      course_id: courseId,
      discount_id: discountForm.discount_id,
      apply_to: discountForm.apply_to,
      target_month: discountForm.apply_to === 'specific_month' ? `${discountForm.target_month}-01` : null,
      organization_id: organization?.id,
    };
    const { error } = await supabase.from('student_discounts').insert(payload);
    if (error) {
      setDiscountError(error.message);
      setSavingDiscount(false);
      return;
    }
    const discount = activeDiscounts.find((d) => d.id === discountForm.discount_id);
    await logAction({
      entity_type: 'discount',
      entity_id: courseId,
      entity_name: course.name,
      action: 'discount_applied',
      description: `Discount "${discount?.name}" applied to ${discountModalEnrollment.student?.first_name} ${discountModalEnrollment.student?.last_name} (${discountForm.apply_to === 'all_months' ? 'all months' : discountForm.target_month})`,
    });
    setSavingDiscount(false);
    setDiscountModalEnrollment(null);
    fetchAll();
  };

  const handleRemoveDiscount = async (sd: StudentDiscount) => {
    if (!confirm('Remove this discount from the student?')) return;
    await supabase.from('student_discounts').delete().eq('id', sd.id);
    fetchAll();
  };

  const getStudentDiscounts = (studentId: string) => studentDiscounts.filter((sd) => sd.student_id === studentId);

  const currentMonthKey = getMonthKey(new Date());

  const isPaidThisMonth = (studentId: string): boolean => {
    const studentPayments = payments.filter((p) => p.student_id === studentId && p.payment_type === 'monthly' && p.billing_month.slice(0, 7) === currentMonthKey);
    if (studentPayments.length === 0) return false;
    return studentPayments.every((p) => p.status === 'paid');
  };

  if (loading) return <Spinner />;
  if (!course) return <EmptyState icon={<BookOpen size={32} />} title="Group not found" description="This group may have been removed." />;

  const totalExpected = payments.reduce((sum, p) => sum + Number(p.amount), 0);
  const totalCollected = payments.reduce((sum, p) => sum + Number(p.amount_paid), 0);
  const isFull = course.capacity !== null && activeEnrollments.length >= course.capacity;

  const tabs = [
    { key: 'students' as const, label: 'Students', icon: <Users size={16} />, count: activeEnrollments.length },
    { key: 'payments' as const, label: 'Payments', icon: <Wallet size={16} />, count: payments.length },
    { key: 'logs' as const, label: 'Activity Logs', icon: <History size={16} />, count: logs.length },
  ];

  return (
    <div>
      <button onClick={onBack} className="mb-4 flex items-center gap-2 text-sm text-slate-500 transition hover:text-slate-900">
        <ArrowLeft size={16} /> Back to Groups
      </button>

      {/* Group header */}
      <div className="mb-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold text-slate-900">{course.name}</h1>
              {course.subject && <Badge status="active" label={course.subject} />}
              {!course.is_active && <Badge status="inactive" label="inactive" />}
            </div>
            {course.description && <p className="mt-2 max-w-2xl text-sm text-slate-500">{course.description}</p>}
          </div>
          <Button variant="secondary" onClick={() => onEdit(course)}>
            <Pencil size={16} /> Edit Group
          </Button>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <InfoItem label="Teacher" value={course.teacher ? `${course.teacher.first_name} ${course.teacher.last_name}` : course.teacher_name} />
          <InfoItem label="Subject" value={course.subject} />
          <InfoItem label="Schedule" value={course.schedule} />
          <InfoItem label="Default Monthly Fee" value={formatCurrency(Number(course.monthly_fee))} />
          <InfoItem label="Duration" value={course.start_date ? `${formatDate(course.start_date)} — ${formatDate(course.end_date)}` : null} />
          <InfoItem label="Office" value={course.office?.name ?? null} />
        </div>

        <div className="mt-6 grid grid-cols-3 gap-3 border-t border-slate-100 pt-4">
          <div>
            <p className="text-xs text-slate-400">Enrolled</p>
            <p className="mt-1 text-lg font-bold text-slate-900">
              {activeEnrollments.length}{course.capacity ? `/${course.capacity}` : ''} {isFull && <span className="text-rose-500 text-sm">— full</span>}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-400">Total Expected</p>
            <p className="mt-1 text-lg font-bold text-slate-900">{formatCurrency(totalExpected)}</p>
          </div>
          <div>
            <p className="text-xs text-slate-400">Total Collected</p>
            <p className="mt-1 text-lg font-bold text-emerald-600">{formatCurrency(totalCollected)}</p>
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

      {/* Students tab */}
      {tab === 'students' && (
        <div>
          <div className="mb-3 flex items-center justify-end gap-3">
            {availableStudents.length === 0 && !isFull && (
              <span className="text-sm text-slate-400">No available students — add students first</span>
            )}
            {isFull && (
              <span className="text-sm text-rose-500">Group is full</span>
            )}
            <Button size="sm" onClick={() => setAddStudentOpen(true)} disabled={isFull || availableStudents.length === 0}>
              <UserPlus size={16} /> Add Student
            </Button>
          </div>
          {enrollments.length === 0 ? (
            <EmptyState icon={<Users size={32} />} title="No students enrolled" description="Add students to this group to start tracking their tuition." />
          ) : (
            <div className="overflow-visible rounded-2xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-6 py-3">Student</th>
                    <th className="px-6 py-3">Phone</th>
                    <th className="px-6 py-3">Monthly Fee</th>
                    <th className="px-6 py-3">Discounts</th>
                    <th className="px-6 py-3">This Month</th>
                    <th className="px-6 py-3">Enrolled</th>
                    <th className="px-6 py-3">Status</th>
                    <th className="px-6 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {enrollments.map((e) => {
                    const sDiscounts = getStudentDiscounts(e.student_id);
                    const feeDiffers = Number(e.individual_monthly_fee) !== Number(course.monthly_fee);
                    return (
                      <tr key={e.id} className="transition hover:bg-slate-50/50">
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-sky-100 text-xs font-semibold text-sky-700">
                              {e.student?.first_name?.[0]}{e.student?.last_name?.[0]}
                            </div>
                            <span className="font-medium text-slate-900">{e.student?.first_name} {e.student?.last_name}</span>
                          </div>
                        </td>
                        <td className="px-6 py-4 text-sm text-slate-600">{e.student?.phone || '—'}</td>
                        <td className="px-6 py-4">
                          <span className={`text-sm font-medium ${feeDiffers ? 'text-sky-700' : 'text-slate-600'}`}>{formatCurrency(Number(e.individual_monthly_fee))}</span>
                          {feeDiffers && <span className="ml-1 text-xs text-slate-400">(custom)</span>}
                        </td>
                        <td className="px-6 py-4">
                          {sDiscounts.length === 0 ? (
                            <span className="text-sm text-slate-400">—</span>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {sDiscounts.map((sd) => (
                                <span key={sd.id} className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
                                  <Gift size={10} />
                                  {sd.discount?.name}
                                  {sd.apply_to === 'specific_month' && sd.target_month && ` (${sd.target_month.slice(0, 7)})`}
                                  <button onClick={() => handleRemoveDiscount(sd)} className="ml-0.5 text-amber-400 hover:text-rose-500"><X size={10} /></button>
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-6 py-4">
                          {e.status === 'active' ? (
                            isPaidThisMonth(e.student_id) ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                                <CheckCircle size={12} /> Paid
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700">
                                <XCircle size={12} /> Unpaid
                              </span>
                            )
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-6 py-4 text-sm text-slate-500">{formatDate(e.enrollment_date)}</td>
                        <td className="px-6 py-4"><Badge status={e.status} /></td>
                        <td className="px-6 py-4">
                          <div className="flex items-center justify-end gap-1">
                            {e.status === 'active' && (
                              <>
                                <button
                                  onClick={() => setTimelineEnrollment(e)}
                                  className="rounded-lg p-2 text-slate-400 transition hover:bg-sky-50 hover:text-sky-600"
                                  title="Payment timeline"
                                >
                                  <Calendar size={16} />
                                </button>
                                <div className="relative">
                                  <button
                                    onClick={() => setMenuOpenFor(menuOpenFor === e.id ? null : e.id)}
                                    className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                                    title="More actions"
                                  >
                                    <MoreVertical size={16} />
                                  </button>
                                  {menuOpenFor === e.id && (
                                    <>
                                      <div className="fixed inset-0 z-40" onClick={() => setMenuOpenFor(null)} />
                                      <div className="absolute right-0 z-50 mt-1 w-48 rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
                                        <button onClick={() => openChangeFee(e)} className="flex w-full items-center gap-2 px-4 py-2 text-sm text-slate-700 transition hover:bg-slate-50">
                                          <DollarSign size={14} /> Change Monthly Fee
                                        </button>
                                        <button onClick={() => openGiveDiscount(e)} className="flex w-full items-center gap-2 px-4 py-2 text-sm text-slate-700 transition hover:bg-slate-50">
                                          <Gift size={14} /> Give Discount
                                        </button>
                                      </div>
                                    </>
                                  )}
                                </div>
                                <button onClick={() => handleRemove(e)} className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600" title="Remove from group">
                                  <Trash2 size={16} />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Payments tab */}
      {tab === 'payments' && (
        <div>
          {payments.length === 0 ? (
            <EmptyState icon={<Wallet size={32} />} title="No payment records" description="Payments for this group will appear here once bills are generated." />
          ) : (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-6 py-3">Month</th>
                    <th className="px-6 py-3">Student</th>
                    <th className="px-6 py-3">Amount</th>
                    <th className="px-6 py-3">Paid</th>
                    <th className="px-6 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payments.map((p) => (
                    <tr key={p.id} className="transition hover:bg-slate-50/50">
                      <td className="px-6 py-4 text-sm text-slate-700">{formatMonth(p.billing_month.slice(0, 7))}</td>
                      <td className="px-6 py-4 text-sm font-medium text-slate-900">{p.student?.first_name} {p.student?.last_name}</td>
                      <td className="px-6 py-4 text-sm text-slate-600">{formatCurrency(Number(p.amount))}</td>
                      <td className="px-6 py-4 text-sm text-emerald-600">{formatCurrency(Number(p.amount_paid))}</td>
                      <td className="px-6 py-4"><Badge status={p.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Logs tab */}
      {tab === 'logs' && (
        <div>
          {logs.length === 0 ? (
            <EmptyState icon={<History size={32} />} title="No activity yet" description="Actions related to this group will be logged here." />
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

      {/* Payment timeline modal */}
      <Modal open={!!timelineEnrollment} onClose={() => setTimelineEnrollment(null)} title="Payment Timeline" size="xl">
        {timelineEnrollment && course && (() => {
          const studentPayments = payments.filter((p) => p.student_id === timelineEnrollment.student_id);
          const sDiscounts = studentDiscounts.filter((sd) => sd.student_id === timelineEnrollment.student_id && sd.course_id === courseId);
          const entries = buildPaymentTimeline(timelineEnrollment, course, studentPayments, currentMonthKey, sDiscounts);
          const hasEndDate = !!course.end_date;
          return (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-sky-100 text-sm font-bold text-sky-700">
                  {timelineEnrollment.student?.first_name?.[0]}{timelineEnrollment.student?.last_name?.[0]}
                </div>
                <div>
                  <p className="font-semibold text-slate-900">{timelineEnrollment.student?.first_name} {timelineEnrollment.student?.last_name}</p>
                  <p className="text-sm text-slate-500">{course.name} — {formatCurrency(Number(timelineEnrollment.individual_monthly_fee || course.monthly_fee))}/mo</p>
                </div>
              </div>
              <PaymentTimeline entries={entries} courseName={course.name} courseFee={Number(timelineEnrollment.individual_monthly_fee || course.monthly_fee)} hasEndDate={hasEndDate} />
            </div>
          );
        })()}
      </Modal>

      {/* Add student modal */}
      <Modal open={addStudentOpen} onClose={() => setAddStudentOpen(false)} title="Add Student to Group" size="sm">
        <div className="space-y-4">
          <Select label="Select Student" value={selectedStudent} onChange={(e) => setSelectedStudent(e.target.value)}>
            <option value="">Choose a student...</option>
            {availableStudents.map((s) => (
              <option key={s.id} value={s.id}>{s.first_name} {s.last_name}</option>
            ))}
          </Select>
          {course && (
            <div className="rounded-lg bg-sky-50 p-3 text-sm text-sky-700">
              The monthly fee will be automatically set to {formatCurrency(Number(course.monthly_fee))} (the group's default). You can change it later per student.
            </div>
          )}
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setAddStudentOpen(false)}>Cancel</Button>
            <Button onClick={handleEnroll} disabled={saving || !selectedStudent}>{saving ? 'Adding...' : 'Add to Group'}</Button>
          </div>
        </div>
      </Modal>

      {/* Change fee modal */}
      <Modal open={!!feeModalEnrollment} onClose={() => setFeeModalEnrollment(null)} title="Change Monthly Fee" size="sm">
        {feeModalEnrollment && (
          <div className="space-y-4">
            <div className="rounded-lg bg-slate-50 p-4">
              <p className="text-sm text-slate-500">Student</p>
              <p className="font-semibold text-slate-900">{feeModalEnrollment.student?.first_name} {feeModalEnrollment.student?.last_name}</p>
              <p className="mt-2 text-sm text-slate-500">Current Fee</p>
              <p className="font-medium text-slate-900">{formatCurrency(Number(feeModalEnrollment.individual_monthly_fee))}</p>
              {course && Number(feeModalEnrollment.individual_monthly_fee) !== Number(course.monthly_fee) && (
                <p className="mt-2 text-xs text-sky-600">Group default: {formatCurrency(Number(course.monthly_fee))}</p>
              )}
            </div>
            <Input label="New Monthly Fee (so'm)" type="number" step="1" min={0} value={feeValue} onChange={(e) => setFeeValue(e.target.value)} />
            <p className="text-xs text-slate-400">This changes the monthly fee for this student only. It will apply to future month calculations.</p>
            <div className="flex justify-end gap-3">
              <Button variant="secondary" onClick={() => setFeeModalEnrollment(null)}>Cancel</Button>
              <Button onClick={handleSaveFee} disabled={savingFee}>{savingFee ? 'Saving...' : 'Save Fee'}</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Give discount modal */}
      <Modal open={!!discountModalEnrollment} onClose={() => setDiscountModalEnrollment(null)} title="Give Discount" size="sm">
        {discountModalEnrollment && (
          <div className="space-y-4">
            <div className="rounded-lg bg-slate-50 p-4">
              <p className="text-sm text-slate-500">Student</p>
              <p className="font-semibold text-slate-900">{discountModalEnrollment.student?.first_name} {discountModalEnrollment.student?.last_name}</p>
              <p className="mt-1 text-sm text-slate-500">Monthly Fee: {formatCurrency(Number(discountModalEnrollment.individual_monthly_fee))}</p>
            </div>
            {activeDiscounts.length === 0 ? (
              <p className="text-sm text-rose-600">No discounts available. Add discounts in Settings &gt; Discounts first.</p>
            ) : (
              <>
                <Select label="Discount *" value={discountForm.discount_id} onChange={(e) => setDiscountForm({ ...discountForm, discount_id: e.target.value })}>
                  <option value="">Select a discount...</option>
                  {activeDiscounts.map((d) => (
                    <option key={d.id} value={d.id}>{d.name} — {d.type === 'percent' ? `${d.value}%` : formatCurrency(d.value)}</option>
                  ))}
                </Select>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">Apply To</label>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setDiscountForm({ ...discountForm, apply_to: 'all_months' })} className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium transition ${discountForm.apply_to === 'all_months' ? 'border-sky-500 bg-sky-50 text-sky-700' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}>Every Month</button>
                    <button type="button" onClick={() => setDiscountForm({ ...discountForm, apply_to: 'specific_month' })} className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium transition ${discountForm.apply_to === 'specific_month' ? 'border-sky-500 bg-sky-50 text-sky-700' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}>Specific Month</button>
                  </div>
                </div>
                {discountForm.apply_to === 'specific_month' && (
                  <Input label="Target Month *" type="month" value={discountForm.target_month} onChange={(e) => setDiscountForm({ ...discountForm, target_month: e.target.value })} />
                )}
                {discountError && <p className="text-sm text-rose-600">{discountError}</p>}
              </>
            )}
            <div className="flex justify-end gap-3">
              <Button variant="secondary" onClick={() => setDiscountModalEnrollment(null)}>Cancel</Button>
              <Button onClick={handleSaveDiscount} disabled={savingDiscount || activeDiscounts.length === 0}>{savingDiscount ? 'Saving...' : 'Apply Discount'}</Button>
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
