import { useState } from 'react';
import { enrollmentsApi, studentDiscountsApi } from '@/api/resources';
import { useCameraLive, useCourseDetail, useDiscounts, useRefresh, useSettings, useStudents, useTimeline } from '@/queries/hooks';
import { currentDate, formatContactPhone } from '@edu/core';
import { GroupFullNote } from '@/components/GroupFullNote';
import { MoveStudentDialog } from '@/components/MoveStudentDialog';
import { FINANCE_KEYS } from '@/queries/keys';
import { ApiError } from '@/api/http';
import { formatCurrency, formatDate, formatDateTime, formatDayMonth, formatMonth, getMonthKey } from '@/lib/format';
import { Button, Badge, Spinner, EmptyState, Modal, Select, Input } from '@/components/ui';
import { ArrowLeft, ArrowRightLeft, BookOpen, Users, UserPlus, Trash2, Pencil, Video, VideoOff, Wallet, History, MoreVertical, DollarSign, Gift, X, Calendar, CheckCircle, XCircle } from 'lucide-react';
import { CameraView } from '@/components/CameraView';
import { AttendanceCalendar } from '@/components/schedule/AttendanceCalendar';
import { ScheduleManager, type ManagerIntent } from '@/components/schedule/ScheduleManager';
import { GroupWeek } from '@/components/school/GroupWeek';
import { useAuth } from '@/lib/auth';
import { dotClass, roomsOf, scheduleTitle } from '@/lib/schedule';
import { shortDay } from '@/lib/sessions';
import { GroupStateBadge } from '@/components/GroupStateBadge';
import { useSchedules } from '@/queries/schedules';
import { PaymentTimeline } from '@/components/PaymentTimeline';
import type { Course, Enrollment, Student, Payment, ActionLog, Discount, StudentDiscount, DiscountApplyTo } from '@/types/database';
import { useI18n } from '@/i18n';
import { activityActionLabel, describeActivity } from '@/i18n/activity';
import { PaymentStopButtons, PaymentStopDialog, type StopRequest } from '@/components/payment-stops/PaymentStopActions';
import { PaymentStopTag } from '@/components/payment-stops/PaymentStopTag';
import { stoppedStudent } from '@/lib/paymentStops';
import { useCan } from '@/lib/permissions';
import { ask } from '@/lib/feedback';
import { phoneCardLabels } from '@/lib/phoneCards';

interface CourseDetailProps {
  courseId: string;
  onBack: () => void;
  onEdit: (c: Course) => void;
}

export function CourseDetail({ courseId, onBack, onEdit }: CourseDetailProps) {
  const can = useCan();
  const { t } = useI18n();
  // Keyed under the courses family, so the edit modal on the list page behind
  // this panel — and any enrolment or fee change made here — refreshes what is
  // on screen instead of waiting for a manual reload.
  const { data, isLoading: loading } = useCourseDetail(courseId);
  const course = (data?.course ?? null) as unknown as Course | null;
  const enrollments = (data?.enrollments ?? []) as unknown as Enrollment[];
  const payments = (data?.payments ?? []) as unknown as Payment[];
  const logs = (data?.logs ?? []) as unknown as ActionLog[];
  const studentDiscounts = (data?.studentDiscounts ?? []) as unknown as StudentDiscount[];
  const { data: studentData } = useStudents({ status: 'active', pageSize: 200 });
  const allStudents = (studentData?.items ?? []) as unknown as Student[];
  const { data: discountData } = useDiscounts({ pageSize: 100 });
  const { data: settings } = useSettings();
  const discounts = (discountData?.items ?? []) as unknown as Discount[];
  const refresh = useRefresh(FINANCE_KEYS);
  // Which room this group is in *right now*, decided by the server's clock.
  // The browser is not asked: a laptop with the wrong time, or simply left
  // open since yesterday, would otherwise offer the wrong camera.
  // Watching a classroom is the Cameras menu's; nobody else asks.
  const { data: live } = useCameraLive(can('cameras.view'));

  // A private school's groups keep a plain weekly list: no schedules, no calendar.
  const { organization } = useAuth();
  const isSchool = organization?.type === 'private_school';
  const { data: scheduleData } = useSchedules(courseId, !isSchool);
  const [manager, setManager] = useState<ManagerIntent | null>(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [stopRequest, setStopRequest] = useState<StopRequest | null>(null);
  const [tab, setTab] = useState<'students' | 'payments' | 'logs'>('students');
  const [addStudentOpen, setAddStudentOpen] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState('');
  // A course centre may give a discount as the student joins; whether it covers
  // the month they join is ticked by default (the owner's decision).
  const [enrollDiscountId, setEnrollDiscountId] = useState('');
  // A centre asks for the day the student starts; their first month is counted from it.
  const [enrollStart, setEnrollStart] = useState('');
  const [discountThisMonth, setDiscountThisMonth] = useState(true);
  const [enrollError, setEnrollError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Action menu
  const [menuOpenFor, setMenuOpenFor] = useState<string | null>(null);

  // Move to another group (course centres): the enrolment being moved.
  const [moving, setMoving] = useState<Enrollment | null>(null);
  const canMove = !isSchool && can('groups.enroll');

  // Change fee modal
  const [feeModalEnrollment, setFeeModalEnrollment] = useState<Enrollment | null>(null);
  const [feeValue, setFeeValue] = useState('');
  const [savingFee, setSavingFee] = useState(false);

  // Discount modal
  const [discountModalEnrollment, setDiscountModalEnrollment] = useState<Enrollment | null>(null);
  const [discountForm, setDiscountForm] = useState({
    discountId: '',
    applyTo: 'all_months' as DiscountApplyTo,
    targetMonth: '',
  });
  const [savingDiscount, setSavingDiscount] = useState(false);
  const [discountError, setDiscountError] = useState<string | null>(null);

  // Timeline modal. The months come from the server, which knows a Kunlik
  // group's lessons, its missed lessons and the due day; the browser does not.
  const [timelineEnrollment, setTimelineEnrollment] = useState<Enrollment | null>(null);
  const { data: timelineData, isLoading: timelineLoading } = useTimeline(
    { studentId: timelineEnrollment?.studentId, courseId },
    Boolean(timelineEnrollment) && can('payments.view'),
  );
  // "This month" for each student comes from the same engine as Debtors, so a
  // month that costs nothing says so instead of "unpaid", and a Kunlik share,
  // a discount or a partial payment all show as they really are.
  const { data: groupTimelines } = useTimeline({ courseId }, can('payments.view'));

  const enrolledStudentIds = new Set(enrollments.filter((e) => e.status === 'active').map((e) => e.studentId));
  const availableStudents = allStudents.filter((s) => !enrolledStudentIds.has(s.id));
  const activeEnrollments = enrollments.filter((e) => e.status === 'active');
  const activeDiscounts = discounts.filter((d) => d.isActive);
  // `null` means "use the group's fee" and 0 is a real full scholarship, so
  // this is `??`, never `||` — and never a bare Number(), which turns null
  // into a 0 so'm fee on screen.
  const feeOf = (e: Enrollment) => Number(e.individualMonthlyFee ?? course?.monthlyFee ?? 0);

  const offerDiscount = !isSchool && can('students.update');

  const openAddStudent = () => {
    setSelectedStudent('');
    setEnrollDiscountId('');
    setEnrollStart('');
    setDiscountThisMonth(true);
    setEnrollError(null);
    setAddStudentOpen(true);
  };

  const handleEnroll = async () => {
    if (!selectedStudent || !course) return;
    if (!isSchool && !enrollStart) {
      setEnrollError(t.groupDetail.startDateRequired);
      return;
    }
    setSaving(true);
    setEnrollError(null);
    try {
      await enrollmentsApi.create({
        studentId: selectedStudent,
        courseId,
        enrollmentDate: isSchool ? currentDate('Asia/Tashkent') : enrollStart,
        status: 'active',
        individualMonthlyFee: null,
        ...(offerDiscount && enrollDiscountId ? { discountId: enrollDiscountId, discountThisMonth } : {}),
      });
      setSelectedStudent('');
      setAddStudentOpen(false);
      void refresh();
    } catch (err) {
      setEnrollError(err instanceof ApiError ? err.message : t.groupDetail.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async (enrollment: Enrollment) => {
    if (!(await ask({ message: t.groupDetail.confirmRemove, action: 'remove' }))) return;
    await enrollmentsApi.update(enrollment.id, { status: 'withdrawn' });
    void refresh();
  };

  const openChangeFee = (e: Enrollment) => {
    setFeeModalEnrollment(e);
    setFeeValue(String(feeOf(e)));
    setMenuOpenFor(null);
  };

  const handleSaveFee = async () => {
    if (!feeModalEnrollment || !course) return;
    setSavingFee(true);
    const newFee = parseFloat(feeValue) || 0;
    await enrollmentsApi.update(feeModalEnrollment.id, { individualMonthlyFee: newFee });
    setSavingFee(false);
    setFeeModalEnrollment(null);
    void refresh();
  };

  const openGiveDiscount = (e: Enrollment) => {
    setDiscountModalEnrollment(e);
    setDiscountForm({ discountId: '', applyTo: 'all_months', targetMonth: '' });
    setDiscountError(null);
    setMenuOpenFor(null);
  };

  const handleSaveDiscount = async () => {
    if (!discountModalEnrollment || !course) return;
    if (!discountForm.discountId) {
      setDiscountError(t.groupDetail.selectDiscountError);
      return;
    }
    setSavingDiscount(true);
    setDiscountError(null);
    const payload = {
      studentId: discountModalEnrollment.studentId,
      courseId: courseId,
      discountId: discountForm.discountId,
      applyTo: discountForm.applyTo,
      targetMonth: discountForm.applyTo === 'specific_month' ? `${discountForm.targetMonth}-01` : null,
    };
    let error: unknown = null;
    try {
      await studentDiscountsApi.create(payload);
    } catch (e) {
      error = e;
    }
    if (error) {
      setDiscountError((error instanceof ApiError ? error.message : t.groupDetail.saveFailed));
      setSavingDiscount(false);
      return;
    }
    const _discount = activeDiscounts.find((d) => d.id === discountForm.discountId);
    setSavingDiscount(false);
    setDiscountModalEnrollment(null);
    void refresh();
  };

  const handleRemoveDiscount = async (sd: StudentDiscount) => {
    if (!(await ask({ message: t.groupDetail.confirmRemoveDiscount, action: 'remove' }))) return;
    await studentDiscountsApi.remove(sd.id);
    void refresh();
  };

  const getStudentDiscounts = (studentId: string) => studentDiscounts.filter((sd) => sd.studentId === studentId);

  const currentMonthKey = getMonthKey(new Date());

  const thisMonthOf = (enrollmentId: string) =>
    groupTimelines?.find((tl) => tl.enrollmentId === enrollmentId)?.entries.find((m) => m.monthKey === currentMonthKey) ?? null;

  const isPaidThisMonth = (studentId: string): boolean => {
    const studentPayments = payments.filter((p) => p.studentId === studentId && p.paymentType === 'monthly' && p.billingMonth.slice(0, 7) === currentMonthKey);
    if (studentPayments.length === 0) return false;
    return studentPayments.every((p) => p.status === 'paid');
  };

  if (loading) return <Spinner />;
  if (!course) return <EmptyState icon={<BookOpen size={32} />} title={t.groupDetail.notFoundTitle} description={t.groupDetail.notFoundBody} />;

  // A room is "this group's" only while this group is the one in it, so the
  // button appears when the lesson starts and goes when it ends.
  const liveRoom = live?.rooms.find((r) => r.now?.courseId === course.id) ?? null;
  const nextRoom = live?.rooms.find((r) => r.next?.courseId === course.id) ?? null;
  // Running schedules, each on its own line; the next one's while none has started.
  const schedules = scheduleData?.schedules ?? [];
  const running = schedules.filter((s) => s.status === 'running');
  const scheduleLines = running.length ? running : schedules.filter((s) => s.status === 'upcoming');
  const today = scheduleData?.today;

  const totalExpected = payments.reduce((sum, p) => sum + Number(p.amount), 0);
  const totalCollected = payments.reduce((sum, p) => sum + Number(p.amountPaid), 0);
  const isFull = course.capacity !== null && activeEnrollments.length >= course.capacity;

  const tabs = [
    { key: 'students' as const, label: t.groupDetail.tabs.students, icon: <Users size={16} />, count: activeEnrollments.length },
    // Money is the Payments menu's to show; without it the tab is not there,
    // rather than there and misleadingly empty.
    ...(can('payments.view')
      ? [{ key: 'payments' as const, label: t.groupDetail.tabs.payments, icon: <Wallet size={16} />, count: payments.length }]
      : []),
    { key: 'logs' as const, label: t.groupDetail.tabs.logs, icon: <History size={16} />, count: logs.length },
  ];

  return (
    <div>
      <button onClick={onBack} className="mb-4 flex items-center gap-2 text-sm text-slate-500 transition hover:text-slate-900">
        <ArrowLeft size={16} /> {t.groupDetail.back}
      </button>

      {/* Group card, with a centre's calendar on its right. It drops underneath on narrow screens. */}
      <div className={isSchool ? 'mb-6' : 'mb-6 grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(24rem,1fr)]'}>
      <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold text-slate-900">{course.name}</h1>
              {course.subject && <Badge status="active" label={course.subject} />}
              <GroupStateBadge course={course} />
            </div>
            {course.description && <p className="mt-2 max-w-2xl text-sm text-slate-500">{course.description}</p>}
          </div>
          <div className="flex shrink-0 flex-col items-end gap-2">
            <div className="flex gap-2">
              {liveRoom?.hasCamera && (
                <Button onClick={() => setCameraOpen(true)}>
                  <Video size={16} /> {t.groupDetail.watchCamera}
                </Button>
              )}
              {can('groups.update') && (
                <Button variant="secondary" onClick={() => onEdit(course)}>
                  <Pencil size={16} /> {t.groupDetail.edit}
                </Button>
              )}
            </div>
            {liveRoom?.now && (
              <p className="flex items-center gap-1.5 text-xs text-slate-500">
                {!liveRoom.hasCamera && <VideoOff size={13} className="text-slate-400" />}
                {liveRoom.hasCamera
                  ? t.groupDetail.liveNow(liveRoom.roomName, liveRoom.now.endTime)
                  : t.groupDetail.noCameraInRoom}
              </p>
            )}
            {!liveRoom && nextRoom?.next && (
              <p className="text-xs text-slate-500">
                {t.groupDetail.nextLesson(nextRoom.roomName, nextRoom.next.startTime)}
              </p>
            )}
          </div>
        </div>

        {isSchool ? (
          <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
            <InfoItem label={t.common.teacher} value={course.teacherName} />
            <InfoItem label={t.common.subject} value={course.subject} />
            <InfoItem label={t.groupDetail.defaultFee} value={formatCurrency(Number(course.monthlyFee))} />
            <InfoItem label={t.common.office} value={course.officeName ?? null} />
            <InfoItem label={t.groupDetail.duration} value={course.startDate ? `${formatDate(course.startDate)} — ${course.endDate ? formatDate(course.endDate) : t.groups.noEndYet}` : null} />
            {course.schedule && <InfoItem label={t.groupDetail.schedule} value={course.schedule} />}
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3">
            {scheduleLines.length === 0 && <InfoItem label={t.common.teacher} value={course.teacherName} />}
            {scheduleLines.length === 0 && <InfoItem label={t.common.subject} value={course.subject} />}
            {scheduleLines.length === 0 && <InfoItem label={t.groupDetail.schedule} value={course.schedule} />}
            <InfoItem label={t.groupDetail.defaultFee} value={formatCurrency(Number(course.monthlyFee))} />
            <InfoItem label={t.common.office} value={course.officeName ?? null} />
            <InfoItem label={t.groupDetail.duration} value={course.startDate ? `${formatDate(course.startDate)} — ${course.endDate ? formatDate(course.endDate) : t.schedules.noEnd}` : null} />
            <InfoItem
              label={t.groupDetail.billing}
              value={settings?.billingType === 'daily' ? t.groups.billingDaily : t.groups.billingMonthly}
            />
            <InfoItem
              label={t.groupDetail.lessonDays}
              value={course.billingWeekdays.map((d) => shortDay(t, d)).join(', ') || null}
            />
          </div>
        )}
        {/* Under Kunlik a group with no lesson days bills the whole month: said here, not hidden. */}
        {!isSchool && settings?.billingType === 'daily' && course.billingWeekdays.length === 0 && (
          <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            <span className="font-medium">{t.groups.noLessonDays}.</span> {t.groups.noLessonDaysHint}
          </p>
        )}

        {scheduleLines.length > 0 && (
          <div className="mt-5">
            <p className="text-xs font-medium text-slate-400">{t.groupDetail.schedule}</p>
            <div className="mt-1.5 space-y-2">
              {scheduleLines.map((schedule) => (
                <div key={schedule.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-4 py-3">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-sm font-medium text-slate-900">
                      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dotClass(schedule.color)}`} />
                      {scheduleTitle(t, schedule.slots)}
                    </p>
                    <p className="mt-0.5 truncate pl-[1.125rem] text-sm text-slate-500">
                      {[schedule.teacherName, roomsOf(schedule.slots)].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  {schedule.nextLesson && (
                    <div className="shrink-0 text-right">
                      <p className="text-xs text-slate-400">{t.schedules.nextLesson}</p>
                      <p className="text-sm font-medium text-slate-900">
                        {schedule.nextLesson.date === today ? t.schedules.today : formatDayMonth(schedule.nextLesson.date)}, {schedule.nextLesson.startTime}
                      </p>
                    </div>
                  )}
                </div>
              ))}
            </div>
            {course.schedule && <p className="mt-2 text-xs text-slate-500">{course.schedule}</p>}
          </div>
        )}

        <div className="mt-auto pt-6">
        <div className="grid grid-cols-3 gap-3 border-t border-slate-100 pt-4">
          <div>
            <p className="text-xs text-slate-400">{t.common.enrolled}</p>
            <p className="mt-1 text-lg font-bold text-slate-900">
              {activeEnrollments.length}{course.capacity ? `/${course.capacity}` : ''} {isFull && <span className="text-rose-500 text-sm">— {t.common.full}</span>}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-400">{t.groupDetail.totalExpected}</p>
            <p className="mt-1 text-lg font-bold text-slate-900">{formatCurrency(totalExpected)}</p>
          </div>
          {/* Collected money comes from payments; without that menu it would read 0. */}
          {can('payments.view') && (
            <div>
              <p className="text-xs text-slate-400">{t.groupDetail.totalCollected}</p>
              <p className="mt-1 text-lg font-bold text-emerald-600">{formatCurrency(totalCollected)}</p>
            </div>
          )}
        </div>
        </div>
      </div>
      {!isSchool && (
        <AttendanceCalendar
          courseId={course.id}
          onManage={() => setManager({ kind: 'list' })}
          onAdd={() => setManager({ kind: 'add' })}
          onMoveLesson={(lesson) => setManager({ kind: 'move', lesson })}
        />
      )}
      </div>

      {isSchool && <GroupWeek courseId={course.id} />}

      {manager && <ScheduleManager course={course} intent={manager} onClose={() => setManager(null)} />}

      <Modal
        open={cameraOpen && Boolean(liveRoom)}
        onClose={() => setCameraOpen(false)}
        title={liveRoom ? `${course.name} — ${liveRoom.roomName}` : course.name}
        size="lg"
      >
        {liveRoom && <CameraView roomId={liveRoom.roomId} roomName={liveRoom.roomName} autoPlay />}
      </Modal>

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
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">{item.count}</span>
          </button>
        ))}
      </div>

      {/* Students tab */}
      {tab === 'students' && (
        <div>
          <div className="mb-3 flex items-center justify-end gap-3">
            {availableStudents.length === 0 && !isFull && (
              <span className="text-sm text-slate-400">{t.groupDetail.noAvailableStudents}</span>
            )}
            {isFull && (
              <span className="text-sm text-rose-500">{t.groupDetail.groupFull}</span>
            )}
            {can('groups.enroll') && (
              <Button size="sm" onClick={openAddStudent} disabled={isFull || availableStudents.length === 0}>
                <UserPlus size={16} /> {t.groupDetail.addStudent}
              </Button>
            )}
          </div>
          {enrollments.length === 0 ? (
            <EmptyState icon={<Users size={32} />} title={t.groupDetail.noStudentsTitle} description={t.groupDetail.noStudentsBody} />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm max-sm:overflow-visible lg:overflow-visible">
              {/* Overflow shows where nothing scrolls sideways (phone cards, a desktop), so a row's menu is not cut off. */}
              {/* A laptop has no room for the phone's own column beside a stopped student's buttons: it goes under the name there. */}
              <table className="w-full phone-cards sm:max-[1599px]:[&_td]:px-4 sm:max-[1599px]:[&_th]:px-4" style={phoneCardLabels([t.common.student, t.common.phone, t.groupDetail.monthlyFee, t.groupDetail.discounts, t.groupDetail.thisMonth, t.common.enrolled, t.common.status, t.common.actions])}>
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-6 py-3">{t.common.student}</th>
                    <th className="px-6 py-3 sm:max-[1599px]:hidden">{t.common.phone}</th>
                    <th className="px-6 py-3">{t.groupDetail.monthlyFee}</th>
                    <th className="px-6 py-3">{t.groupDetail.discounts}</th>
                    <th className="px-6 py-3">{t.groupDetail.thisMonth}</th>
                    <th className="px-6 py-3">{t.common.enrolled}</th>
                    <th className="px-6 py-3">{t.common.status}</th>
                    <th className="px-6 py-3 text-right">{t.common.actions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {enrollments.map((e) => {
                    const sDiscounts = getStudentDiscounts(e.studentId);
                    const feeDiffers = e.individualMonthlyFee !== null && feeOf(e) !== Number(course.monthlyFee);
                    return (
                      <tr key={e.id} className="transition hover:bg-slate-50/50">
                        <td data-phone="title" className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-sky-100 text-xs font-semibold text-sky-700">
                              {e.studentName?.[0]}
                            </div>
                            <div>
                              <span className="font-medium text-slate-900">{e.studentName}</span>
                              <span className="hidden whitespace-nowrap text-xs text-slate-500 sm:max-[1599px]:block">{formatContactPhone(e.studentPhone)}</span>
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-6 py-4 text-sm text-slate-600 sm:max-[1599px]:hidden">{formatContactPhone(e.studentPhone) || '—'}</td>
                        <td className="px-6 py-4">
                          <span className={`text-sm font-medium ${feeDiffers ? 'text-sky-700' : 'text-slate-600'}`}>{formatCurrency(feeOf(e))}</span>
                          {feeDiffers && <span className="ml-1 text-xs text-slate-400">({t.common.custom})</span>}
                        </td>
                        <td className="px-6 py-4">
                          {sDiscounts.length === 0 ? (
                            <span className="text-sm text-slate-400">—</span>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {sDiscounts.map((sd) => (
                                <span key={sd.id} className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
                                  <Gift size={10} />
                                  {sd.discountName}
                                  {sd.applyTo === 'specific_month' && sd.targetMonth && ` (${sd.targetMonth.slice(0, 7)})`}
                                  {sd.applyTo === 'all_months' && sd.fromMonth && ` (${t.groupDetail.discountFrom(formatMonth(sd.fromMonth.slice(0, 7)))})`}
                                  {can('students.update') && <button onClick={() => handleRemoveDiscount(sd)} className="ml-0.5 text-amber-400 hover:text-rose-500"><X size={10} /></button>}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-6 py-4">
                          {e.status === 'active' && thisMonthOf(e.id) ? (
                            <Badge status={thisMonthOf(e.id)!.status} />
                          ) : e.status === 'active' ? (
                            isPaidThisMonth(e.studentId) ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                                <CheckCircle size={12} /> {t.status.paid}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700">
                                <XCircle size={12} /> {t.status.unpaid}
                              </span>
                            )
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-6 py-4 text-sm text-slate-500">{formatDate(e.enrollmentDate)}</td>
                        <td className="px-6 py-4">
                          {e.paymentStop ? <PaymentStopTag stop={e.paymentStop} /> : <Badge status={e.status} />}
                          {e.endedByMove && (
                            <span className="mt-1 block text-xs text-slate-500">
                              {e.movedToCourseName ? t.moveStudent.movedTo(e.movedToCourseName) : t.moveStudent.movedAway}
                            </span>
                          )}
                        </td>
                        <td data-phone="actions" className="px-6 py-4">
                          <div className="flex flex-wrap items-center justify-end gap-1">
                            {e.paymentStop && <PaymentStopButtons student={stoppedStudent(e, e.paymentStop)} onAsk={setStopRequest} />}
                            {e.status === 'active' && (
                              <div className="flex items-center gap-1">
                                <button
                                  onClick={() => setTimelineEnrollment(e)}
                                  className="rounded-lg p-2 text-slate-400 transition hover:bg-sky-50 hover:text-sky-600"
                                  title={t.groupDetail.paymentTimeline}
                                >
                                  <Calendar size={16} />
                                </button>
                                <div className="relative">
                                  <button
                                    onClick={() => setMenuOpenFor(menuOpenFor === e.id ? null : e.id)}
                                    className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                                    title={t.groupDetail.moreActions}
                                  >
                                    <MoreVertical size={16} />
                                  </button>
                                  {menuOpenFor === e.id && (
                                    <>
                                      <div className="fixed inset-0 z-40" onClick={() => setMenuOpenFor(null)} />
                                      <div className="absolute right-0 z-50 mt-1 w-48 rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
                                        {can('groups.enroll') && (
                                          <button onClick={() => openChangeFee(e)} className="flex w-full items-center gap-2 px-4 py-2 text-sm text-slate-700 transition hover:bg-slate-50">
                                            <DollarSign size={14} /> {t.groupDetail.changeFee}
                                          </button>
                                        )}
                                        {can('students.update') && (
                                          <button onClick={() => openGiveDiscount(e)} className="flex w-full items-center gap-2 px-4 py-2 text-sm text-slate-700 transition hover:bg-slate-50">
                                            <Gift size={14} /> {t.groupDetail.giveDiscount}
                                          </button>
                                        )}
                                        {canMove && (
                                          <button
                                            onClick={() => {
                                              setMenuOpenFor(null);
                                              setMoving(e);
                                            }}
                                            className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-50"
                                          >
                                            <ArrowRightLeft size={14} className="shrink-0" /> {t.moveStudent.action}
                                          </button>
                                        )}
                                      </div>
                                    </>
                                  )}
                                </div>
                                {can('groups.enroll') && (
                                  <button onClick={() => handleRemove(e)} className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600" title={t.groupDetail.removeFromGroup}>
                                    <Trash2 size={16} />
                                  </button>
                                )}
                              </div>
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
            <EmptyState icon={<Wallet size={32} />} title={t.groupDetail.noPaymentsTitle} description={t.groupDetail.noPaymentsBody} />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full phone-cards" style={phoneCardLabels([t.common.month, t.common.student, t.common.amount, t.common.paid, t.common.status])}>
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-6 py-3">{t.common.month}</th>
                    <th className="px-6 py-3">{t.common.student}</th>
                    <th className="px-6 py-3">{t.common.amount}</th>
                    <th className="px-6 py-3">{t.common.paid}</th>
                    <th className="px-6 py-3">{t.common.status}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payments.map((p) => (
                    <tr key={p.id} className="transition hover:bg-slate-50/50">
                      <td className="px-6 py-4 text-sm text-slate-700">{formatMonth(p.billingMonth.slice(0, 7))}</td>
                      <td className="px-6 py-4 text-sm font-medium text-slate-900">{p.studentName}</td>
                      <td className="px-6 py-4 text-sm text-slate-600">{formatCurrency(Number(p.amount))}</td>
                      <td className="px-6 py-4 text-sm text-emerald-600">{formatCurrency(Number(p.amountPaid))}</td>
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
            <EmptyState icon={<History size={32} />} title={t.activity.emptyTitle} description={t.activity.emptyGroup} />
          ) : (
            <div className="space-y-2">
              {logs.map((log) => (
                <div key={log.id} className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                    <History size={16} />
                  </div>
                  <div className="flex-1">
                    <p className="text-sm text-slate-900">{describeActivity(t, log)}</p>
                    <p className="mt-0.5 text-xs text-slate-400">{formatDateTime(log.createdAt)}</p>
                  </div>
                  <Badge status="active" label={activityActionLabel(t, log.action)} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <PaymentStopDialog request={stopRequest} onClose={() => setStopRequest(null)} />

      {/* Payment timeline modal */}
      <Modal open={!!timelineEnrollment} onClose={() => setTimelineEnrollment(null)} title={t.timeline.title} size="xl">
        {timelineEnrollment && course && (() => {
          const entries = (timelineData ?? []).find((tl) => tl.studentId === timelineEnrollment.studentId)?.entries ?? [];
          const hasEndDate = !!course.endDate;
          return (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-sky-100 text-sm font-bold text-sky-700">
                  {timelineEnrollment.studentName?.[0]}
                </div>
                <div>
                  <p className="font-semibold text-slate-900">{timelineEnrollment.studentName}</p>
                  <p className="text-sm text-slate-500">{course.name} — {formatCurrency(feeOf(timelineEnrollment))}{t.common.perMonth}</p>
                </div>
              </div>
              {timelineLoading ? (
                <Spinner />
              ) : (
                <PaymentTimeline entries={entries} courseName={course.name} courseFee={feeOf(timelineEnrollment)} hasEndDate={hasEndDate} />
              )}
            </div>
          );
        })()}
      </Modal>

      {/* Add student modal */}
      <Modal open={addStudentOpen} onClose={() => setAddStudentOpen(false)} title={t.groupDetail.addStudentTitle} size="sm">
        <div className="space-y-4">
          <Select label={t.groupDetail.selectStudent} value={selectedStudent} onChange={(e) => setSelectedStudent(e.target.value)}>
            <option value="">{t.groupDetail.chooseStudent}</option>
            {availableStudents.map((s) => (
              <option key={s.id} value={s.id}>{s.firstName} {s.lastName}</option>
            ))}
          </Select>
          {!isSchool && (
            <div>
              <Input
                label={`${t.groupDetail.startDate} *`}
                type="date"
                required
                min={course?.startDate ?? undefined}
                value={enrollStart}
                onChange={(e) => setEnrollStart(e.target.value)}
              />
              <p className="mt-1 text-xs text-slate-500">{t.groupDetail.startDateHint}</p>
            </div>
          )}
          <GroupFullNote course={course ?? undefined} />
          {course && (
            <div className="rounded-lg bg-sky-50 p-3 text-sm text-sky-700">
              {t.groupDetail.defaultFeeNote(formatCurrency(Number(course.monthlyFee)))}
            </div>
          )}
          {offerDiscount && activeDiscounts.length > 0 && (
            <div className="space-y-2">
              <Select label={t.groupDetail.discountOptional} value={enrollDiscountId} onChange={(e) => setEnrollDiscountId(e.target.value)}>
                <option value="">{t.groupDetail.noDiscount}</option>
                {activeDiscounts.map((d) => (
                  <option key={d.id} value={d.id}>{d.name} — {d.type === 'percent' ? `${d.value}%` : formatCurrency(d.value)}</option>
                ))}
              </Select>
              {enrollDiscountId && (
                <label className="flex items-start gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={discountThisMonth}
                    onChange={(e) => setDiscountThisMonth(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                  />
                  <span>
                    {t.groupDetail.discountThisMonth}
                    <span className="block text-xs text-slate-500">{t.groupDetail.discountThisMonthHint}</span>
                  </span>
                </label>
              )}
            </div>
          )}
          {enrollError && <p className="text-sm text-rose-600">{enrollError}</p>}
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setAddStudentOpen(false)}>{t.common.cancel}</Button>
            <Button onClick={handleEnroll} disabled={saving || !selectedStudent}>{saving ? t.groupDetail.adding : t.groupDetail.addToGroup}</Button>
          </div>
        </div>
      </Modal>

      {moving && course && (
        <MoveStudentDialog
          enrollment={moving}
          course={course}
          discounts={studentDiscounts.filter((sd) => sd.studentId === moving.studentId && sd.courseId === course.id)}
          onClose={() => setMoving(null)}
        />
      )}

      {/* Change fee modal */}
      <Modal open={!!feeModalEnrollment} onClose={() => setFeeModalEnrollment(null)} title={t.groupDetail.changeFee} size="sm">
        {feeModalEnrollment && (
          <div className="space-y-4">
            <div className="rounded-lg bg-slate-50 p-4">
              <p className="text-sm text-slate-500">{t.common.student}</p>
              <p className="font-semibold text-slate-900">{feeModalEnrollment.studentName}</p>
              <p className="mt-2 text-sm text-slate-500">{t.groupDetail.currentFee}</p>
              <p className="font-medium text-slate-900">{formatCurrency(feeOf(feeModalEnrollment))}</p>
              {course && feeModalEnrollment.individualMonthlyFee !== null && feeOf(feeModalEnrollment) !== Number(course.monthlyFee) && (
                <p className="mt-2 text-xs text-sky-600">{t.groupDetail.groupDefault(formatCurrency(Number(course.monthlyFee)))}</p>
              )}
            </div>
            <Input label={t.groupDetail.newFeeCurrency} type="number" step="1" min={0} value={feeValue} onChange={(e) => setFeeValue(e.target.value)} />
            <p className="text-xs text-slate-400">{t.groupDetail.feeNote}</p>
            <div className="flex justify-end gap-3">
              <Button variant="secondary" onClick={() => setFeeModalEnrollment(null)}>{t.common.cancel}</Button>
              <Button onClick={handleSaveFee} disabled={savingFee}>{savingFee ? t.common.saving : t.groupDetail.saveFee}</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Give discount modal */}
      <Modal open={!!discountModalEnrollment} onClose={() => setDiscountModalEnrollment(null)} title={t.groupDetail.giveDiscount} size="sm">
        {discountModalEnrollment && (
          <div className="space-y-4">
            <div className="rounded-lg bg-slate-50 p-4">
              <p className="text-sm text-slate-500">{t.common.student}</p>
              <p className="font-semibold text-slate-900">{discountModalEnrollment.studentName}</p>
              <p className="mt-1 text-sm text-slate-500">{t.groupDetail.monthlyFeeLine(formatCurrency(feeOf(discountModalEnrollment)))}</p>
            </div>
            {activeDiscounts.length === 0 ? (
              <p className="text-sm text-rose-600">{t.groupDetail.noDiscounts}</p>
            ) : (
              <>
                <Select label={`${t.groupDetail.discount} *`} value={discountForm.discountId} onChange={(e) => setDiscountForm({ ...discountForm, discountId: e.target.value })}>
                  <option value="">{t.groupDetail.selectDiscount}</option>
                  {activeDiscounts.map((d) => (
                    <option key={d.id} value={d.id}>{d.name} — {d.type === 'percent' ? `${d.value}%` : formatCurrency(d.value)}</option>
                  ))}
                </Select>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">{t.groupDetail.applyTo}</label>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setDiscountForm({ ...discountForm, applyTo: 'all_months' })} className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium transition ${discountForm.applyTo === 'all_months' ? 'border-sky-500 bg-sky-50 text-sky-700' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}>{t.groupDetail.everyMonth}</button>
                    <button type="button" onClick={() => setDiscountForm({ ...discountForm, applyTo: 'specific_month' })} className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium transition ${discountForm.applyTo === 'specific_month' ? 'border-sky-500 bg-sky-50 text-sky-700' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}>{t.groupDetail.specificMonth}</button>
                  </div>
                </div>
                {discountForm.applyTo === 'specific_month' && (
                  <Input label={`${t.groupDetail.targetMonth} *`} type="month" value={discountForm.targetMonth} onChange={(e) => setDiscountForm({ ...discountForm, targetMonth: e.target.value })} />
                )}
                {discountError && <p className="text-sm text-rose-600">{discountError}</p>}
              </>
            )}
            <div className="flex justify-end gap-3">
              <Button variant="secondary" onClick={() => setDiscountModalEnrollment(null)}>{t.common.cancel}</Button>
              <Button onClick={handleSaveDiscount} disabled={savingDiscount || activeDiscounts.length === 0}>{savingDiscount ? t.common.saving : t.groupDetail.applyDiscount}</Button>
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
