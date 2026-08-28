import { useEffect, useState } from 'react';
import {
  activityApi,
  coursesApi,
  enrollmentsApi,
  financeApi,
  paymentsApi,
  settingsApi,
  studentDiscountsApi,
  studentsApi,
} from '@/api/resources';
import { useTimeline } from '@/queries/hooks';
import { ApiError } from '@/api/http';
import { formatCurrency, formatDate, formatDateTime, formatMonth, getMonthKey } from '@/lib/format';
import { Button, Badge, Spinner, EmptyState, Modal, Select, Input } from '@/components/ui';
import { PaymentTimeline } from '@/components/PaymentTimeline';
import { ArrowLeft, Wallet, BookOpen, History, UserPlus, Trash2, Pencil, User, Plus, CheckCircle, Calendar, ChevronDown } from 'lucide-react';
import type { Student, Course, Enrollment, Payment, ActionLog, PaymentStatus, PaymentType, Settings as SettingsType, StudentDiscount } from '@/types/database';

interface StudentDetailProps {
  studentId: string;
  onBack: () => void;
  onEdit: (s: Student) => void;
}

export function StudentDetail({ studentId, onBack, onEdit }: StudentDetailProps) {
  const [student, setStudent] = useState<Student | null>(null);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [logs, setLogs] = useState<ActionLog[]>([]);
  const [allCourses, setAllCourses] = useState<Course[]>([]);
  const [settings, setSettings] = useState<SettingsType | null>(null);
  const [_studentDiscounts, setStudentDiscounts] = useState<StudentDiscount[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'groups' | 'payments' | 'months' | 'logs'>('groups');
  const [addGroupOpen, setAddGroupOpen] = useState(false);
  const [selectedCourse, setSelectedCourse] = useState('');
  const [saving, setSaving] = useState(false);

  // Payment modal
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payForm, setPayForm] = useState({
    courseId: '',
    amount: 0,
    amountPaid: 0,
    billingMonth: '',
    dueDate: '',
    status: 'pending' as PaymentStatus,
    paymentType: 'monthly' as PaymentType,
    paymentMethod: 'cash',
    notes: '',
  });
  const [payError, setPayError] = useState<string | null>(null);

  // Record payment on existing record
  const [recordPayModal, setRecordPayModal] = useState<Payment | null>(null);
  const [recordAmount, setRecordAmount] = useState('');
  const [recordMethod, setRecordMethod] = useState('cash');

  // Accordion state for Payment Months tab
  const [openAccordions, setOpenAccordions] = useState<Set<string>>(new Set());

  // The billing engine runs on the server; this is its answer for this student.
  const { data: timelines } = useTimeline({ studentId });

  const fetchAll = async () => {
    setLoading(true);
    const [studentRes, enrollmentsRes, paymentsRes, logsRes, coursesRes, settingsRes, discountsRes] = await Promise.all([
      studentsApi.get(studentId),
      enrollmentsApi.list({ studentId, pageSize: 100 }),
      paymentsApi.list({ studentId, pageSize: 200 }),
      activityApi.list({ entityType: 'student', entityId: studentId }),
      coursesApi.list({ pageSize: 100 }),
      settingsApi.get(),
      studentDiscountsApi.list({ studentId, pageSize: 100 }),
    ]);
    setStudent(studentRes as unknown as Student);
    setEnrollments(enrollmentsRes.items as unknown as Enrollment[]);
    setPayments(paymentsRes.items as unknown as Payment[]);
    setLogs(logsRes.items as unknown as ActionLog[]);
    setAllCourses(coursesRes.items as unknown as Course[]);
    setSettings(settingsRes as unknown as SettingsType);
    setStudentDiscounts(discountsRes.items as unknown as StudentDiscount[]);
    setLoading(false);
  };

  useEffect(() => {
    fetchAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentId]);

  const enrolledCourseIds = new Set(enrollments.map((e) => e.courseId));
  const availableCourses = allCourses.filter((c) => !enrolledCourseIds.has(c.id));

  const handleEnroll = async () => {
    if (!selectedCourse || !student) return;
    setSaving(true);
    const _course = allCourses.find((c) => c.id === selectedCourse);
    await enrollmentsApi.create({
      studentId,
      courseId: selectedCourse,
      enrollmentDate: new Date().toISOString().slice(0, 10),
      status: 'active',
      // Null means "use the group fee", so a later fee change reaches this
      // student. Copying the fee here would silently freeze it.
      individualMonthlyFee: null,
    });
    setSaving(false);
    setSelectedCourse('');
    setAddGroupOpen(false);
    fetchAll();
  };

  const handleWithdraw = async (enrollment: Enrollment) => {
    if (!confirm('Remove this student from the group?')) return;
    await enrollmentsApi.update(enrollment.id, { status: 'withdrawn' });
    fetchAll();
  };

  const openAddPayment = () => {
    const now = new Date();
    const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    setPayForm({
      courseId: '',
      amount: 0,
      amountPaid: 0,
      billingMonth: monthKey,
      dueDate: '',
      status: 'pending',
      paymentType: 'monthly',
      paymentMethod: settings?.paymentMethods[0] ?? 'cash',
      notes: '',
    });
    setPayError(null);
    setPayModalOpen(true);
  };

  const handleAddPayment = async () => {
    if (!student) return;
    if (!payForm.courseId) {
      setPayError('Please select a group.');
      return;
    }
    setSaving(true);
    setPayError(null);
    const payload = {
      studentId: studentId,
      courseId: payForm.courseId,
      amount: payForm.amount,
      amountPaid: payForm.amountPaid,
      billingMonth: `${payForm.billingMonth}-01`,
      dueDate: payForm.dueDate || null,
      status: payForm.status,
      paymentType: payForm.paymentType,
      paymentMethod: payForm.paymentMethod || null,
      notes: payForm.notes || null,
      paidAt: payForm.status === 'paid' ? new Date().toISOString() : null,
    };
    try {
      await paymentsApi.create(payload);
      setPayModalOpen(false);
      fetchAll();
    } catch (err) {
      setPayError(err instanceof ApiError ? err.message : 'Could not save the payment.');
    } finally {
      setSaving(false);
    }
  };

  const openRecordPay = (p: Payment) => {
    setRecordPayModal(p);
    setRecordAmount((Number(p.amount) - Number(p.amountPaid)).toString());
    setRecordMethod(settings?.paymentMethods[0] ?? 'cash');
  };

  const handleRecordPay = async () => {
    if (!recordPayModal || !student) return;
    setSaving(true);
    const amount = parseFloat(recordAmount) || 0;
    // One call that adds to the existing month under a row lock. The client
    // no longer computes the new total, which is what allowed two concurrent
    // recordings to overwrite each other.
    await financeApi.record({
      studentId,
      courseId: recordPayModal.courseId,
      billingMonth: String(recordPayModal.billingMonth).slice(0, 7),
      amount,
      paymentMethod: recordMethod,
    });

    setSaving(false);
    setRecordPayModal(null);
    fetchAll();
  };

  const handleMarkPaid = async (p: Payment) => {
    if (!student) return;
    await financeApi.markPaid(p.id, p.paymentMethod ?? 'cash');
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
  const totalPaid = payments.reduce((sum, p) => sum + Number(p.amountPaid), 0);
  const totalDue = payments.reduce((sum, p) => sum + Number(p.amount), 0);
  const outstanding = totalDue - totalPaid;
  const unpaidCount = payments.filter((p) => p.status !== 'paid').length;

  const _currentMonthKey = getMonthKey(new Date());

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
              {student.firstName[0]}{student.lastName[0]}
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">{student.firstName} {student.lastName}</h1>
              <div className="mt-1 flex items-center gap-2">
                <Badge status={student.status} />
                <span className="text-sm text-slate-400">Joined {formatDate(student.createdAt)}</span>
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
          <InfoItem label="Date of Birth" value={formatDate(student.dateOfBirth)} />
          <InfoItem label="Gender" value={student.gender ? student.gender.charAt(0).toUpperCase() + student.gender.slice(1) : null} />
          <InfoItem label="Guardian" value={student.guardianName} />
          <InfoItem label="Guardian Phone" value={student.guardianPhone} />
          <InfoItem label="Address" value={student.address} />
          <InfoItem label="Subjects" value={student.subjects && student.subjects.length > 0 ? student.subjects.join(', ') : null} />
          <InfoItem label="Office" value={student.officeName ?? null} />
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
                      <td className="px-6 py-4 font-medium text-slate-900">{e.courseName ?? '—'}</td>
                      <td className="px-6 py-4">{'—'}</td>
                      <td className="px-6 py-4 text-sm text-slate-600">{formatCurrency(Number(e.individualMonthlyFee ?? 0))}</td>
                      <td className="px-6 py-4 text-sm text-slate-500">{formatDate(e.enrollmentDate)}</td>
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
                    const owed = Number(p.amount) - Number(p.amountPaid);
                    return (
                      <tr key={p.id} className={`transition hover:bg-slate-50/50 ${p.status === 'overdue' ? 'bg-rose-50/30' : ''}`}>
                        <td className="px-6 py-4 text-sm text-slate-700">
                          {p.paymentType === 'monthly' ? formatMonth(p.billingMonth.slice(0, 7)) : formatDate(p.billingMonth)}
                        </td>
                        <td className="px-6 py-4 text-sm text-slate-600">{p.courseName ?? '—'}</td>
                        <td className="px-6 py-4">
                          <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${p.paymentType === 'one_time' ? 'bg-violet-50 text-violet-700' : 'bg-sky-50 text-sky-700'}`}>
                            {p.paymentType === 'one_time' ? 'One-Time' : 'Monthly'}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-sm font-medium text-slate-900">{formatCurrency(Number(p.amount))}</td>
                        <td className="px-6 py-4 text-sm text-emerald-600">{formatCurrency(Number(p.amountPaid))}</td>
                        <td className={`px-6 py-4 text-sm font-bold ${owed > 0 ? 'text-rose-600' : 'text-slate-400'}`}>{formatCurrency(owed)}</td>
                        <td className="px-6 py-4 text-sm capitalize text-slate-500">{p.paymentMethod ?? '—'}</td>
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
              {/* enrollments are already ordered by enrollmentDate desc — latest first */}
              {activeEnrollments.map((e) => {
                const course = allCourses.find((c) => c.id === e.courseId);
                if (!course) return null;
                // Entries come from GET /payments/timeline, which runs the same
                // engine on the server against the same inputs.
                const entries =
                  (timelines ?? []).find((t) => t.enrollmentId === e.id)?.entries ?? [];
                const hasEndDate = !!course.endDate;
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
                            {formatCurrency(Number(e.individualMonthlyFee || course.monthlyFee))}/mo
                            {course.startDate && ` — Started ${formatDate(course.startDate)}`}
                            {course.endDate ? ` — Ends ${formatDate(course.endDate)}` : ' — No end date'}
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
                          <PaymentTimeline entries={entries} courseName={course.name} courseFee={Number(e.individualMonthlyFee || course.monthlyFee)} hasEndDate={hasEndDate} />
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
                    <p className="mt-0.5 text-xs text-slate-400">{formatDateTime(log.createdAt)}</p>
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
              <option key={c.id} value={c.id}>{c.name} — {formatCurrency(Number(c.monthlyFee))}/mo</option>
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
            <Select label="Payment Type" value={payForm.paymentType} onChange={(e) => setPayForm({ ...payForm, paymentType: e.target.value as PaymentType })}>
              <option value="monthly">Monthly</option>
              <option value="one_time">One-Time</option>
            </Select>
            <Select label="Group *" value={payForm.courseId} onChange={(e) => setPayForm({ ...payForm, courseId: e.target.value })}>
              <option value="">Select a group...</option>
              {enrollments.filter((e) => e.status === 'active').map((e) => (
                <option key={e.courseId} value={e.courseId}>{e.courseName}</option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Input label="Amount (so'm) *" type="number" step="1" min={0} value={payForm.amount || ''} onChange={(e) => setPayForm({ ...payForm, amount: parseFloat(e.target.value) || 0 })} />
            <Input label="Amount Paid (so'm)" type="number" step="1" min={0} value={payForm.amountPaid || ''} onChange={(e) => setPayForm({ ...payForm, amountPaid: parseFloat(e.target.value) || 0 })} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            {payForm.paymentType === 'monthly' ? (
              <Input label="Billing Month *" type="month" value={payForm.billingMonth} onChange={(e) => setPayForm({ ...payForm, billingMonth: e.target.value })} />
            ) : (
              <Input label="Date *" type="date" value={payForm.billingMonth} onChange={(e) => setPayForm({ ...payForm, billingMonth: e.target.value })} />
            )}
            <Input label="Due Date" type="date" value={payForm.dueDate} onChange={(e) => setPayForm({ ...payForm, dueDate: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Select label="Status" value={payForm.status} onChange={(e) => setPayForm({ ...payForm, status: e.target.value as PaymentStatus })}>
              <option value="pending">Pending</option>
              <option value="partial">Partial</option>
              <option value="paid">Paid</option>
              <option value="overdue">Overdue</option>
            </Select>
            <Select label="Payment Method" value={payForm.paymentMethod} onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })}>
              {settings?.paymentMethods.map((m) => (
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
              <p className="text-sm text-slate-500">{recordPayModal.courseName}</p>
              <div className="mt-2 flex justify-between text-sm">
                <span className="text-slate-500">Total Billed</span>
                <span className="font-medium text-slate-900">{formatCurrency(Number(recordPayModal.amount))}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-slate-500">Already Paid</span>
                <span className="font-medium text-emerald-600">{formatCurrency(Number(recordPayModal.amountPaid))}</span>
              </div>
              <div className="mt-2 flex justify-between border-t border-slate-200 pt-2 text-sm">
                <span className="text-slate-500">Remaining</span>
                <span className="font-bold text-rose-600">{formatCurrency(Number(recordPayModal.amount) - Number(recordPayModal.amountPaid))}</span>
              </div>
            </div>
            <Input label="Payment Amount (so'm)" type="number" step="1" min={0} value={recordAmount} onChange={(e) => setRecordAmount(e.target.value)} />
            <Select label="Payment Method" value={recordMethod} onChange={(e) => setRecordMethod(e.target.value)}>
              {settings?.paymentMethods.map((m) => (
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
