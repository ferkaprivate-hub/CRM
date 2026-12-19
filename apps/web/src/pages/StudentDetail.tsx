import { useEffect, useState } from 'react';
import { enrollmentsApi, financeApi, paymentsApi } from '@/api/resources';
import type { StudentBalanceDto } from '@edu/contracts';
import { useActivity, useAllCourses, useRefresh, useSettings, useStudentBalance, useStudentDetail, useTimeline } from '@/queries/hooks';
import { FINANCE_KEYS } from '@/queries/keys';
import { ApiError } from '@/api/http';
import { currentDate, formatContactPhone } from '@edu/core';
import { GroupFullNote } from '@/components/GroupFullNote';
import { formatCurrency, formatDate, formatMonth } from '@/lib/format';
import { Button, Badge, Spinner, EmptyState, Modal, Select, Input } from '@/components/ui';
import { StudentLessonsCard } from '@/components/schedule/StudentLessonsCard';
import { PaymentTimeline } from '@/components/PaymentTimeline';
import { ActivityList } from '@/components/ActivityList';
import { usePages } from '@/lib/usePages';
import { PaymentStopTag } from '@/components/payment-stops/PaymentStopTag';
import { ArrowLeft, BookOpen, Calendar, CalendarDays, CheckCircle, ChevronDown, ClipboardList, History, Pencil, Plus, Trash2, User, UserCheck, UserPlus, Wallet, FileSignature } from 'lucide-react';
import type { Student, Enrollment, Payment, PaymentType, Settings as SettingsType } from '@/types/database';
import { useI18n } from '@/i18n';
import { labelOf } from '@/i18n/text';
import { useAuth } from '@/lib/auth';
import { useStudentAcademic } from '@/queries/school';
import { StudentCalendarTab } from '@/components/school/StudentWeek';
import { studentNumber } from '@/lib/school';
import {
  AcademicHistoryTab,
  SchoolGradesTab,
  SchoolStudentActions,
  StudentAttendanceTab,
} from '@/pages/school/StudentSchoolPanel';
import { StudentOpenTasks, StudentTaskButton, StudentTaskHistory } from '@/components/StudentTasks';
import { StudentContractButton, StudentContractList } from '@/components/StudentContracts';
import { useCan } from '@/lib/permissions';
import { ask } from '@/lib/feedback';
import { phoneCardLabels } from '@/lib/phoneCards';

interface StudentDetailProps {
  studentId: string;
  onBack: () => void;
  onEdit: (s: Student) => void;
}

export function StudentDetail({ studentId, onBack, onEdit }: StudentDetailProps) {
  const can = useCan();
  const { t } = useI18n();
  // Private schools get their academic record alongside the course-centre view.
  const { organization } = useAuth();
  const isSchool = organization?.type === 'private_school';
  // A course centre student's lessons stand beside the details, for whoever the
  // server answers about them; a school has none of it and never asks.
  const showLessons = organization?.type === 'course_center' && can('students.view');
  const { data: academic } = useStudentAcademic(studentId, isSchool);
  // One cache entry, keyed under the students family, so any write that
  // invalidates `['students']` — including the edit modal on the list page
  // behind this panel — refreshes what is on screen here without a reload.
  const { data, isLoading: loading } = useStudentDetail(studentId);
  const student = (data?.student ?? null) as unknown as Student | null;
  const enrollments = (data?.enrollments ?? []) as unknown as Enrollment[];
  const payments = (data?.payments ?? []) as unknown as Payment[];
  // Activity grows without end, so it comes a page at a time; its count is on the tab.
  const logPages = usePages();
  const seesLogs = can('students.view', 'groups.view');
  const { data: logs } = useActivity('student', studentId, { page: logPages.page, pageSize: logPages.perPage }, seesLogs);
  const { data: allCourses = [] } = useAllCourses();
  const { data: settingsData } = useSettings();
  const settings = (settingsData ?? null) as unknown as SettingsType | null;
  const refresh = useRefresh(FINANCE_KEYS);

  const [tab, setTab] = useState<
    | 'groups'
    | 'payments'
    | 'months'
    | 'logs'
    | 'tasks'
    | 'contracts'
    | 'history'
    | 'schoolGrades'
    | 'attendance'
    | 'calendar'
  >('groups');
  const [addGroupOpen, setAddGroupOpen] = useState(false);
  const [selectedCourse, setSelectedCourse] = useState('');
  // A centre asks for the day the student starts in the group; billing counts from it.
  const [enrollStart, setEnrollStart] = useState('');
  const [enrollError, setEnrollError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Payment modal
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payForm, setPayForm] = useState({
    courseId: '',
    amount: 0,
    amountPaid: 0,
    billingMonth: '',
    dueDate: '',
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
  // Only a role that can see payments asks for the month-by-month timeline.
  const { data: timelines } = useTimeline({ studentId }, can('payments.view'));
  // Billed, paid and outstanding are the server's. Adding up the payment rows
  // here said a student who had never paid owed nothing: a month nobody has
  // recorded has no row. Outstanding is this student's line on Debtors → Total.
  const { data: balance } = useStudentBalance(studentId, can('payments.view'));

  // `null` means "use the group's fee" and 0 is a real full scholarship, so
  // this is `??`, never `||` — and never a bare Number(), which turns null
  // into a 0 so'm fee on screen.
  const feeOf = (e: Enrollment) =>
    Number(e.individualMonthlyFee ?? allCourses.find((c) => c.id === e.courseId)?.monthlyFee ?? 0);

  const enrolledCourseIds = new Set(enrollments.map((e) => e.courseId));
  const availableCourses = allCourses.filter((c) => !enrolledCourseIds.has(c.id));

  const handleEnroll = async () => {
    if (!selectedCourse || !student) return;
    if (!isSchool && !enrollStart) {
      setEnrollError(t.groupDetail.startDateRequired);
      return;
    }
    setSaving(true);
    setEnrollError(null);
    try {
      await enrollmentsApi.create({
        studentId,
        courseId: selectedCourse,
        enrollmentDate: isSchool ? currentDate('Asia/Tashkent') : enrollStart,
        status: 'active',
        // Null means "use the group fee", so a later fee change reaches this
        // student. Copying the fee here would silently freeze it.
        individualMonthlyFee: null,
      });
      setSelectedCourse('');
      setAddGroupOpen(false);
      void refresh();
    } catch (err) {
      setEnrollError(err instanceof ApiError ? err.message : t.groupDetail.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  const openAddGroup = () => {
    setSelectedCourse('');
    setEnrollStart('');
    setEnrollError(null);
    setAddGroupOpen(true);
  };

  const handleWithdraw = async (enrollment: Enrollment) => {
    if (!(await ask({ message: t.studentDetail.confirmWithdraw, action: 'remove' }))) return;
    await enrollmentsApi.update(enrollment.id, { status: 'withdrawn' });
    void refresh();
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
      setPayError(t.studentDetail.selectGroupError);
      return;
    }
    setSaving(true);
    setPayError(null);
    // Exactly the fields the API accepts; the status follows the amounts on the server.
    const payload = {
      studentId: studentId,
      courseId: payForm.courseId,
      amount: payForm.amount,
      amountPaid: payForm.amountPaid,
      billingMonth: payForm.billingMonth.slice(0, 7),
      dueDate: payForm.dueDate || null,
      paymentType: payForm.paymentType,
      paymentMethod: payForm.paymentMethod || null,
      notes: payForm.notes || null,
    };
    try {
      await paymentsApi.create(payload);
      setPayModalOpen(false);
      void refresh();
    } catch (err) {
      setPayError(err instanceof ApiError ? err.message : t.studentDetail.paymentFailed);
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
    void refresh();
  };

  const handleMarkPaid = async (p: Payment) => {
    if (!student) return;
    await financeApi.markPaid(p.id, p.paymentMethod ?? 'cash');
    void refresh();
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
  if (!student) return <EmptyState icon={<User size={32} />} title={t.studentDetail.notFoundTitle} description={t.studentDetail.notFoundBody} />;

  const activeEnrollments = enrollments.filter((e) => e.status === 'active');
  // What is late, whether or not it has a payment row, and one-time payments still to pay.
  const unpaidCount =
    (balance?.lateMonths ?? 0) + payments.filter((p) => p.paymentType === 'one_time' && p.status !== 'paid').length;
  // The rows of Payment History are the records only; said under the totals when those count more.
  const beyondRows = balance !== undefined && balance.billed !== payments.reduce((sum, p) => sum + Number(p.amount), 0);

  const timelineOf = (enrollmentId: string) => (timelines ?? []).find((tl) => tl.enrollmentId === enrollmentId);
  // A group the student has left is here while something is still owed for it.
  const monthsOf = enrollments.filter((e) => e.status === 'active' || (timelineOf(e.id)?.balance.outstanding ?? 0) > 0);

  const studentName = `${student.firstName} ${student.lastName}`;
  const actions = (
    <div className="flex flex-wrap gap-2">
      <StudentContractButton studentId={studentId} studentName={studentName} guardianName={student.guardianName ?? null} />
      <StudentTaskButton studentId={studentId} studentName={studentName} />
      {isSchool && <SchoolStudentActions studentId={studentId} studentName={studentName} />}
      {can('students.update') && (
        <Button variant="secondary" onClick={() => onEdit(student)}>
          <Pencil size={16} /> {t.studentDetail.editProfile}
        </Button>
      )}
    </div>
  );

  const tabs = [
    ...(isSchool
      ? [
          {
            key: 'history' as const,
            label: t.school.profile.academicHistory,
            icon: <History size={16} />,
            count: academic?.history.length ?? 0,
          },
          {
            key: 'schoolGrades' as const,
            label: t.school.profile.grades,
            icon: <ClipboardList size={16} />,
            count: academic?.years.length ?? 0,
          },
          {
            key: 'calendar' as const,
            label: t.school.week.tab,
            icon: <CalendarDays size={16} />,
          },
          {
            key: 'attendance' as const,
            label: t.school.attendance.tab,
            icon: <UserCheck size={16} />,
          },
        ]
      : []),
    { key: 'groups' as const, label: t.studentDetail.tabs.groups, icon: <BookOpen size={16} />, count: activeEnrollments.length },
    // Money is the Payments menu's to show; a role without it never sees these tabs.
    ...(can('payments.view')
      ? [
          { key: 'months' as const, label: t.studentDetail.tabs.months, icon: <Calendar size={16} />, count: monthsOf.length },
          { key: 'payments' as const, label: t.studentDetail.tabs.payments, icon: <Wallet size={16} />, count: payments.length },
        ]
      : []),
    { key: 'contracts' as const, label: t.studentContracts.tab, icon: <FileSignature size={16} /> },
    { key: 'logs' as const, label: t.studentDetail.tabs.logs, icon: <History size={16} />, count: logs?.total ?? 0 },
    // Next to the activity log, because both answer "what happened here".
    ...(can('tasks.view') ? [{ key: 'tasks' as const, label: t.tasks.historyTab, icon: <ClipboardList size={16} /> }] : []),
  ];

  return (
    <div>
      <button onClick={onBack} className="mb-4 flex items-center gap-2 text-sm text-slate-500 transition hover:text-slate-900">
        <ArrowLeft size={16} /> {t.studentDetail.back}
      </button>

      <StudentOpenTasks studentId={studentId} />

      {/* Profile header: at a course centre the details and the attendance calendar, half each from 1280 px up. */}
      {isSchool ? (
        <div className="mb-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-center gap-4">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-sky-100 text-xl font-bold text-sky-700">
                {student.firstName[0]}{student.lastName[0]}
              </div>
              <div>
                <h1 className="text-2xl font-bold text-slate-900">{studentName}</h1>
                <div className="mt-1 flex items-center gap-2">
                  <Badge status={student.status} />
                  <span className="text-sm text-slate-400">{t.studentDetail.joined(formatDate(student.createdAt))}</span>
                </div>
              </div>
            </div>
            {actions}
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <InfoItem label={t.school.profile.studentId} value={studentNumber(student.studentNumber)} />
            <InfoItem
              label={t.school.profile.currentClass}
              value={academic?.currentClass ? `${academic.currentClass.className} · ${academic.currentClass.academicYearName}` : null}
            />
            <InfoItem label={t.common.email} value={student.email} />
            <InfoItem label={t.common.phone} value={formatContactPhone(student.phone) || null} />
            <InfoItem label={t.students.dateOfBirth} value={formatDate(student.dateOfBirth)} />
            <InfoItem label={t.students.gender} value={student.gender ? t.gender[student.gender] : null} />
            <InfoItem label={t.studentDetail.guardian} value={student.guardianName} />
            <InfoItem label={t.students.guardianPhone} value={formatContactPhone(student.guardianPhone) || null} />
            <InfoItem label={t.common.address} value={student.address} />
            <InfoItem label={t.common.subjects} value={student.subjects && student.subjects.length > 0 ? student.subjects.join(', ') : null} />
            <InfoItem label={t.common.office} value={student.officeName ?? null} />
          </div>

          {/* Billed, paid and owed are the Payments menu's to show. */}
          {can('payments.view') && (
            <BalanceSums balance={balance} className="mt-6" />
          )}
        </div>
      ) : (
        <div className={`mb-6 grid grid-cols-1 gap-4 sm:gap-5 ${showLessons ? 'xl:grid-cols-2' : ''}`}>
          <section className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:px-6 sm:py-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex min-w-0 items-center gap-4">
                <div className="flex h-[3.25rem] w-[3.25rem] shrink-0 items-center justify-center rounded-2xl bg-sky-100 text-lg font-bold text-sky-700 sm:h-16 sm:w-16 sm:text-xl">
                  {student.firstName[0]}{student.lastName[0]}
                </div>
                <div className="min-w-0">
                  <h1 className="break-words text-xl font-bold text-slate-900 sm:text-2xl">{studentName}</h1>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <Badge status={student.status} />
                    <span className="text-sm text-slate-400">{t.studentDetail.joined(formatDate(student.createdAt))}</span>
                  </div>
                </div>
              </div>
              {actions}
            </div>

            <div className="my-6 grid grid-cols-2 gap-4 sm:grid-cols-3">
              <InfoItem wrap label={t.common.phone} value={formatContactPhone(student.phone) || null} />
              <InfoItem wrap label={t.studentDetail.guardian} value={student.guardianName} />
              <InfoItem wrap label={t.students.guardianPhone} value={formatContactPhone(student.guardianPhone) || null} />
              <InfoItem wrap label={t.students.dateOfBirth} value={formatDate(student.dateOfBirth)} />
              <InfoItem wrap label={t.students.gender} value={student.gender ? t.gender[student.gender] : null} />
              <InfoItem wrap label={t.common.email} value={student.email} />
              <InfoItem wrap label={t.common.subjects} value={(student.subjects ?? []).join(', ') || null} />
              <InfoItem wrap label={t.common.office} value={student.officeName ?? null} />
              <div className="col-span-2 sm:col-span-1">
                <InfoItem wrap label={t.common.address} value={student.address} />
              </div>
            </div>

            {/* Billed, paid and owed are the Payments menu's to show. */}
            {can('payments.view') && (
              <BalanceSums balance={balance} className="mt-auto" />
            )}
          </section>

          {showLessons && <StudentLessonsCard key={studentId} studentId={studentId} />}
        </div>
      )}

      {/* Tabs */}
      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200">
        {tabs.map((item) => (
          <button
            key={item.key}
            onClick={() => setTab(item.key)}
            className={`flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition ${
              tab === item.key ? 'border-sky-600 text-sky-700' : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            {item.icon}
            {item.label}
            {item.count !== undefined && (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">{item.count}</span>
            )}
          </button>
        ))}
      </div>

      {tab === 'history' && <AcademicHistoryTab studentId={studentId} />}
      {tab === 'schoolGrades' && <SchoolGradesTab studentId={studentId} />}
      {tab === 'calendar' && <StudentCalendarTab studentId={studentId} />}
      {tab === 'attendance' && <StudentAttendanceTab studentId={studentId} />}

      {/* Groups tab */}
      {tab === 'groups' && (
        <div>
          <div className="mb-3 flex justify-end">
            {can('groups.enroll') && (
              <Button size="sm" onClick={openAddGroup} disabled={availableCourses.length === 0}>
                <UserPlus size={16} /> {t.studentDetail.addToGroup}
              </Button>
            )}
          </div>
          {enrollments.length === 0 ? (
            <EmptyState icon={<BookOpen size={32} />} title={t.studentDetail.noGroupsTitle} description={t.studentDetail.noGroupsBody} />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full phone-cards" style={phoneCardLabels([t.common.group, t.common.subject, t.studentDetail.monthlyFee, t.common.enrolled, t.common.status, t.common.action])}>
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-6 py-3">{t.common.group}</th>
                    <th className="px-6 py-3">{t.common.subject}</th>
                    <th className="px-6 py-3">{t.studentDetail.monthlyFee}</th>
                    <th className="px-6 py-3">{t.common.enrolled}</th>
                    <th className="px-6 py-3">{t.common.status}</th>
                    <th className="px-6 py-3 text-right">{t.common.action}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {enrollments.map((e) => (
                    <tr key={e.id} className="transition hover:bg-slate-50/50">
                      <td data-phone="title" className="px-6 py-4 font-medium text-slate-900">{e.courseName ?? '—'}</td>
                      <td className="px-6 py-4">{'—'}</td>
                      <td className="px-6 py-4 text-sm text-slate-600">{formatCurrency(feeOf(e))}</td>
                      <td className="px-6 py-4 text-sm text-slate-500">{formatDate(e.enrollmentDate)}</td>
                      <td className="px-6 py-4">{e.paymentStop ? <PaymentStopTag stop={e.paymentStop} /> : <Badge status={e.status} />}</td>
                      <td data-phone="actions" className="px-6 py-4 text-right">
                        {e.status === 'active' && can('groups.enroll') && (
                          <button onClick={() => handleWithdraw(e)} className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600" title={t.studentDetail.removeFromGroup}>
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
                  <Wallet size={14} /> {t.studentDetail.unpaidCount(unpaidCount)}
                </span>
              )}
            </div>
            {can('payments.create') && <Button size="sm" onClick={openAddPayment}><Plus size={16} /> {t.studentDetail.addPayment}</Button>}
          </div>
          {payments.length === 0 ? (
            <EmptyState icon={<Wallet size={32} />} title={t.studentDetail.noPaymentsTitle} description={t.studentDetail.noPaymentsBody} />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full phone-cards" style={phoneCardLabels([t.studentDetail.monthOrDate, t.common.group, t.common.type, t.common.billed, t.common.paid, t.common.owed, t.common.method, t.common.status, t.common.actions])}>
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-6 py-3">{t.studentDetail.monthOrDate}</th>
                    <th className="px-6 py-3">{t.common.group}</th>
                    <th className="px-6 py-3">{t.common.type}</th>
                    <th className="px-6 py-3">{t.common.billed}</th>
                    <th className="px-6 py-3">{t.common.paid}</th>
                    <th className="px-6 py-3">{t.common.owed}</th>
                    <th className="px-6 py-3">{t.common.method}</th>
                    <th className="px-6 py-3">{t.common.status}</th>
                    <th className="px-6 py-3 text-right">{t.common.actions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payments.map((p) => {
                    const owed = Number(p.amount) - Number(p.amountPaid);
                    return (
                      <tr key={p.id} className={`transition hover:bg-slate-50/50 ${p.status === 'overdue' ? 'bg-rose-50/30' : ''}`}>
                        <td data-phone="title" className="px-6 py-4 text-sm text-slate-700">
                          {p.paymentType === 'monthly' ? formatMonth(p.billingMonth.slice(0, 7)) : formatDate(p.billingMonth)}
                        </td>
                        <td className="px-6 py-4 text-sm text-slate-600">{p.courseName ?? '—'}</td>
                        <td className="px-6 py-4">
                          <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${p.paymentType === 'one_time' ? 'bg-violet-50 text-violet-700' : 'bg-sky-50 text-sky-700'}`}>
                            {t.paymentTypes[p.paymentType]}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-sm font-medium text-slate-900">{formatCurrency(Number(p.amount))}</td>
                        <td className="px-6 py-4 text-sm text-emerald-600">{formatCurrency(Number(p.amountPaid))}</td>
                        <td className={`px-6 py-4 text-sm font-bold ${owed > 0 ? 'text-rose-600' : 'text-slate-400'}`}>{formatCurrency(owed)}</td>
                        <td className="px-6 py-4 text-sm capitalize text-slate-500">{labelOf(t.paymentMethods, p.paymentMethod)}</td>
                        <td className="px-6 py-4"><Badge status={p.status} /></td>
                        <td data-phone="actions" className="px-6 py-4">
                          <div className="flex justify-end gap-1">
                            {p.status !== 'paid' && (
                              <>
                                {can('payments.create') && <Button size="sm" variant="secondary" onClick={() => openRecordPay(p)}>{t.studentDetail.pay}</Button>}
                                {can('payments.create') && (
                                  <button onClick={() => handleMarkPaid(p)} className="rounded-lg p-2 text-slate-400 transition hover:bg-emerald-50 hover:text-emerald-600" title={t.studentDetail.markPaid}>
                                    <CheckCircle size={16} />
                                  </button>
                                )}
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
                    <td colSpan={3} className="px-6 py-3 text-sm font-semibold text-slate-700">{t.common.totals}</td>
                    <td data-label={t.common.billed} className="px-6 py-3 text-sm font-bold text-slate-900">{balance ? formatCurrency(balance.billed) : '—'}</td>
                    <td data-label={t.common.paid} className="px-6 py-3 text-sm font-bold text-emerald-600">{balance ? formatCurrency(balance.paid) : '—'}</td>
                    <td data-label={t.common.owed} className="px-6 py-3 text-sm font-bold text-rose-600">{balance ? formatCurrency(balance.outstanding) : '—'}</td>
                    <td colSpan={3}></td>
                  </tr>
                </tfoot>
              </table>
              {beyondRows && <p className="border-t border-slate-100 bg-slate-50 px-6 py-3 text-xs text-slate-500">{t.studentDetail.totalsNote}</p>}
            </div>
          )}
        </div>
      )}

      {/* Payment Months tab */}
      {tab === 'months' && (
        <div>
          {monthsOf.length === 0 ? (
            <EmptyState icon={<Calendar size={32} />} title={t.studentDetail.noActiveGroupsTitle} description={t.studentDetail.noActiveGroupsBody} />
          ) : (
            <div className="space-y-3">
              {/* enrollments are already ordered by enrollmentDate desc — latest first */}
              {monthsOf.map((e) => {
                const course = allCourses.find((c) => c.id === e.courseId);
                if (!course) return null;
                // Entries come from GET /payments/timeline, which runs the same
                // engine on the server against the same inputs.
                const timeline = timelineOf(e.id);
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
                            {formatCurrency(feeOf(e))}{t.common.perMonth}
                            {course.startDate && t.studentDetail.startedOn(formatDate(course.startDate))}
                            {course.endDate ? t.studentDetail.endsOn(formatDate(course.endDate)) : t.studentDetail.noEndDate}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {e.status !== 'active' && <Badge status={e.status} />}
                        {course.level && <Badge status={course.level} />}
                        <ChevronDown
                          size={20}
                          className={`text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                        />
                      </div>
                    </button>
                    {isOpen && (
                      <div className="border-t border-slate-100 p-5">
                        {!timeline?.entries.length ? (
                          <p className="text-sm text-slate-400">{t.studentDetail.noMonthsYet}</p>
                        ) : (
                          <PaymentTimeline entries={timeline.entries} balance={timeline.balance} courseName={course.name} courseFee={feeOf(e)} hasEndDate={hasEndDate} />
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
        <ActivityList entityType="student" entityId={studentId} pages={logPages} empty={t.activity.emptyStudent} enabled={seesLogs} />
      )}

      {tab === 'tasks' && <StudentTaskHistory studentId={studentId} />}
      {tab === 'contracts' && <StudentContractList studentId={studentId} />}

      {/* Add to group modal */}
      <Modal open={addGroupOpen} onClose={() => setAddGroupOpen(false)} title={t.studentDetail.addToGroup} size="sm">
        <div className="space-y-4">
          <Select label={t.studentDetail.selectGroup} value={selectedCourse} onChange={(e) => setSelectedCourse(e.target.value)}>
            <option value="">{t.studentDetail.chooseGroup}</option>
            {availableCourses.map((c) => (
              <option key={c.id} value={c.id}>{c.name} — {formatCurrency(Number(c.monthlyFee))}{t.common.perMonth}</option>
            ))}
          </Select>
          {!isSchool && (
            <div>
              <Input
                label={`${t.groupDetail.startDate} *`}
                type="date"
                required
                min={allCourses.find((c) => c.id === selectedCourse)?.startDate ?? undefined}
                value={enrollStart}
                onChange={(e) => setEnrollStart(e.target.value)}
              />
              <p className="mt-1 text-xs text-slate-500">{t.groupDetail.startDateHint}</p>
            </div>
          )}
          {selectedCourse && <GroupFullNote course={allCourses.find((c) => c.id === selectedCourse)} />}
          {enrollError && <p className="text-sm text-rose-600">{enrollError}</p>}
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setAddGroupOpen(false)}>{t.common.cancel}</Button>
            <Button onClick={handleEnroll} disabled={saving || !selectedCourse}>{saving ? t.studentDetail.adding : t.studentDetail.enroll}</Button>
          </div>
        </div>
      </Modal>

      {/* Add payment modal */}
      <Modal open={payModalOpen} onClose={() => setPayModalOpen(false)} title={t.studentDetail.addPayment} size="md">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Select label={t.common.paymentType} value={payForm.paymentType} onChange={(e) => setPayForm({ ...payForm, paymentType: e.target.value as PaymentType })}>
              <option value="monthly">{t.paymentTypes.monthly}</option>
              <option value="one_time">{t.paymentTypes.one_time}</option>
            </Select>
            <Select label={`${t.common.group} *`} value={payForm.courseId} onChange={(e) => setPayForm({ ...payForm, courseId: e.target.value })}>
              <option value="">{t.studentDetail.selectGroupPlaceholder}</option>
              {enrollments.filter((e) => e.status === 'active').map((e) => (
                <option key={e.courseId} value={e.courseId}>{e.courseName}</option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Input label={`${t.common.amountCurrency} *`} type="number" step="1" min={0} value={payForm.amount || ''} onChange={(e) => setPayForm({ ...payForm, amount: parseFloat(e.target.value) || 0 })} />
            <Input label={t.studentDetail.amountPaidCurrency} type="number" step="1" min={0} value={payForm.amountPaid || ''} onChange={(e) => setPayForm({ ...payForm, amountPaid: parseFloat(e.target.value) || 0 })} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            {payForm.paymentType === 'monthly' ? (
              <Input label={`${t.common.billingMonth} *`} type="month" value={payForm.billingMonth} onChange={(e) => setPayForm({ ...payForm, billingMonth: e.target.value })} />
            ) : (
              <Input label={`${t.common.date} *`} type="date" value={payForm.billingMonth} onChange={(e) => setPayForm({ ...payForm, billingMonth: e.target.value })} />
            )}
            <Input label={t.common.dueDate} type="date" value={payForm.dueDate} onChange={(e) => setPayForm({ ...payForm, dueDate: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Select label={t.common.paymentMethod} value={payForm.paymentMethod} onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })}>
              {settings?.paymentMethods.map((m) => (
                <option key={m} value={m}>{labelOf(t.paymentMethods, m)}</option>
              ))}
            </Select>
          </div>
          {payError && <p className="text-sm text-rose-600">{payError}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" onClick={() => setPayModalOpen(false)}>{t.common.cancel}</Button>
            <Button onClick={handleAddPayment} disabled={saving}>{saving ? t.common.saving : t.studentDetail.addPayment}</Button>
          </div>
        </div>
      </Modal>

      {/* Record payment on existing record */}
      <Modal open={!!recordPayModal} onClose={() => setRecordPayModal(null)} title={t.studentDetail.recordPayment} size="sm">
        {recordPayModal && (
          <div className="space-y-4">
            <div className="rounded-lg bg-slate-50 p-4">
              <p className="text-sm text-slate-500">{recordPayModal.courseName}</p>
              <div className="mt-2 flex justify-between text-sm">
                <span className="text-slate-500">{t.common.totalBilled}</span>
                <span className="font-medium text-slate-900">{formatCurrency(Number(recordPayModal.amount))}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-slate-500">{t.studentDetail.alreadyPaid}</span>
                <span className="font-medium text-emerald-600">{formatCurrency(Number(recordPayModal.amountPaid))}</span>
              </div>
              <div className="mt-2 flex justify-between border-t border-slate-200 pt-2 text-sm">
                <span className="text-slate-500">{t.studentDetail.remaining}</span>
                <span className="font-bold text-rose-600">{formatCurrency(Number(recordPayModal.amount) - Number(recordPayModal.amountPaid))}</span>
              </div>
            </div>
            <Input label={t.studentDetail.paymentAmountCurrency} type="number" step="1" min={0} value={recordAmount} onChange={(e) => setRecordAmount(e.target.value)} />
            <Select label={t.common.paymentMethod} value={recordMethod} onChange={(e) => setRecordMethod(e.target.value)}>
              {settings?.paymentMethods.map((m) => (
                <option key={m} value={m}>{labelOf(t.paymentMethods, m)}</option>
              ))}
            </Select>
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="secondary" onClick={() => setRecordPayModal(null)}>{t.common.cancel}</Button>
              <Button onClick={handleRecordPay} disabled={saving}>{saving ? t.common.saving : t.studentDetail.recordPayment}</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

/** `wrap`: in a narrow column, where a long address or email breaks instead of running over its neighbour. */
function InfoItem({ label, value, wrap = false }: { label: string; value: string | null; wrap?: boolean }) {
  return (
    <div className={wrap ? 'min-w-0 break-words' : undefined}>
      <p className="text-xs font-medium text-slate-400">{label}</p>
      <p className="mt-0.5 text-sm text-slate-700">{value || '—'}</p>
    </div>
  );
}

/**
 * Billed, paid and outstanding under a student's details, by the Debtors rule
 * (`GET /payments/balance`), with what else there is between the three: money
 * paid over a month's fee, and one-time payments nobody counts as a debt.
 */
function BalanceSums({ balance, className }: { balance: StudentBalanceDto | undefined; className: string }) {
  const { t } = useI18n();
  return (
    <div className={`${className} border-t border-slate-100 pt-4`}>
      <div className="grid grid-cols-3 gap-3">
        <Sum label={t.common.totalBilled} amount={balance?.billed} tone="text-slate-900" />
        <Sum label={t.common.totalPaid} amount={balance?.paid} tone="text-emerald-600" />
        <Sum label={t.common.outstanding} amount={balance?.outstanding} tone="text-rose-600" />
      </div>
      {balance && (balance.overpaid > 0 || balance.oneTimeLeft > 0) && (
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
          {balance.overpaid > 0 && <span className="font-medium text-violet-700">{t.timeline.overpaid(formatCurrency(balance.overpaid))}</span>}
          {balance.oneTimeLeft > 0 && <span>{t.studentDetail.oneTimeLeft(formatCurrency(balance.oneTimeLeft))}</span>}
        </p>
      )}
    </div>
  );
}

/** One of the three sums under the details. In a narrow column the currency goes to the next line, never half the number. */
function Sum({ label, amount, tone }: { label: string; amount: number | undefined; tone: string }) {
  const text = amount === undefined ? '— ' : formatCurrency(amount);
  const unit = text.lastIndexOf(' ');
  return (
    <div className="flex min-w-0 flex-col justify-between">
      <p className="break-words text-xs text-slate-400">{label}</p>
      <p className={`mt-1 text-sm font-bold sm:text-lg ${tone}`}>
        <span className="whitespace-nowrap">{text.slice(0, unit)}</span> {text.slice(unit + 1)}
      </p>
    </div>
  );
}
