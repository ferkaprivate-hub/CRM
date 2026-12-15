import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, Clock, Lock, Pencil } from 'lucide-react';
import type { AttendanceStatus, CalendarLessonDto, LessonDetailDto } from '@edu/contracts';
import { schedulesApi } from '@/api/schedules';
import { ApiError } from '@/api/http';
import { Button, Modal, Spinner } from '@/components/ui';
import { StoppedPill } from '@/components/payment-stops/PaymentStopTag';
import { ChargeToggle } from './ChargeToggle';
import { useI18n } from '@/i18n';
import { formatDateTime, formatDayMonth } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import { useCan } from '@/lib/permissions';
import { dotClass, weekdayOf } from '@/lib/schedule';
import { ATTENDANCE_VALUES, attendanceInitial, attendanceLabel, attendanceTone, weekdayLabel } from '@/lib/school';
import { useRefresh } from '@/queries/hooks';
import { ATTENDANCE_KEYS, qk } from '@/queries/keys';
import { useLessonDetail } from '@/queries/schedules';

/** Enough to name a lesson before it has loaded, and to tell two on one date apart. */
export interface LessonRef {
  sessionId: string;
  originalDate: string;
  color: number;
  startTime: string;
  endTime: string;
  teacherName: string | null;
}

type Draft = Record<string, { status: AttendanceStatus; reason: string; charged: boolean | null }>;

const missed = (status: AttendanceStatus | null): boolean => status === 'absent' || status === 'excused';

/** Kelmadi is still paid for, Sababli is not, until somebody says otherwise. */
const defaultCharge = (status: AttendanceStatus): boolean | null => (missed(status) ? status === 'absent' : null);

const draftOf = (detail: LessonDetailDto): Draft =>
  Object.fromEntries(
    detail.students.map((s) => [
      s.studentId,
      { status: s.status ?? 'present', reason: s.reason ?? '', charged: s.charged ?? defaultCharge(s.status ?? 'present') },
    ]),
  );

/**
 * In the group that day but stopped for an unpaid fee: named, so nobody looks
 * for them, and not to be marked. The server keeps them off the register.
 */
function StoppedRows({ students }: { students: LessonDetailDto['stoppedStudents'] }) {
  const { t } = useI18n();
  if (!students?.length) return null;
  return (
    <div className="divide-y divide-slate-100 border-t border-slate-100">
      {students.map((student) => (
        <div key={student.studentId} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
          <p className="min-w-0 truncate text-sm font-medium text-slate-400 sm:flex-1">{student.fullName}</p>
          <StoppedPill />
          <span className="text-xs text-slate-500 max-sm:basis-full">{t.paymentStops.register.locked}</span>
        </div>
      ))}
    </div>
  );
}

function Register({
  detail,
  draft,
  onChange,
}: {
  detail: LessonDetailDto;
  draft: Draft;
  onChange: (next: Draft) => void;
}) {
  const { t } = useI18n();
  const daily = detail.billingType === 'daily';
  const set = (studentId: string, change: Partial<Draft[string]>) =>
    onChange({ ...draft, [studentId]: { ...draft[studentId], ...change } });

  return (
    <div className="divide-y divide-slate-100">
      {detail.students.map((student) => {
        const row = draft[student.studentId];
        if (!row) return null;
        return (
          <div key={student.studentId} className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:gap-3">
            <p className="min-w-0 flex-1 truncate text-sm font-medium text-slate-900">{student.fullName}</p>
            <div className="flex gap-1.5">
              {ATTENDANCE_VALUES.map((status) => (
                <button
                  key={status}
                  type="button"
                  title={attendanceLabel(t, status)}
                  aria-pressed={row.status === status}
                  onClick={() => set(student.studentId, { status, charged: defaultCharge(status) })}
                  className={`h-8 min-w-[2.25rem] flex-1 rounded-lg px-2 text-xs font-semibold ring-1 ring-inset transition sm:flex-none ${
                    row.status === status ? attendanceTone(status) : 'text-slate-400 ring-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {attendanceInitial(t, status)}
                </button>
              ))}
            </div>
            {/* Everyone starts as "came"; only someone who did not has anything to explain. */}
            <div className="space-y-1.5 sm:w-48">
              {row.status !== 'present' && (
                <input
                  value={row.reason}
                  maxLength={300}
                  onChange={(e) => set(student.studentId, { reason: e.target.value })}
                  placeholder={t.school.attendance.reasonPlaceholder}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                />
              )}
              {daily && missed(row.status) && row.charged !== null && (
                <ChargeToggle
                  charged={row.charged}
                  editable={detail.canCharge}
                  onChange={(charged) => set(student.studentId, { charged })}
                />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Summary({
  detail,
  onCharge,
  charging,
}: {
  detail: LessonDetailDto;
  onCharge: (studentId: string, charged: boolean) => void;
  charging: string | null;
}) {
  const { t } = useI18n();
  const daily = detail.billingType === 'daily';
  const marked = detail.students.filter((s) => s.status !== null);
  const missing = marked.filter((s) => s.status !== 'present');
  const here = marked.filter((s) => s.status === 'present').length;
  const late = marked.filter((s) => s.status === 'late').length;

  return (
    <div>
      <p className="text-sm font-semibold text-slate-900">{t.schedules.window.cameOf(here + late, marked.length)}</p>
      {detail.recordedAt && (
        <p className="mt-0.5 text-xs text-slate-500">
          {[t.school.attendance.completed, detail.recordedByName, formatDateTime(detail.recordedAt)].filter(Boolean).join(' · ')}
        </p>
      )}
      <div className="mt-3 divide-y divide-slate-100">
        {missing.map((student) => (
          <div key={student.studentId} className="flex items-center justify-between gap-3 py-2.5">
            <p className="min-w-0 truncate text-sm font-medium text-slate-900">{student.fullName}</p>
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
              {student.reason && <span className="hidden text-xs text-slate-500 sm:inline">{student.reason}</span>}
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${attendanceTone(student.status)}`}>
                {attendanceLabel(t, student.status as AttendanceStatus)}
              </span>
              {daily && missed(student.status) && (
                <ChargeToggle
                  charged={student.charged ?? student.status === 'absent'}
                  editable={detail.canCharge}
                  busy={charging === student.studentId}
                  onChange={(charged) => onCharge(student.studentId, charged)}
                />
              )}
            </div>
          </div>
        ))}
        {here > 0 && (
          <div className="flex items-center justify-between gap-3 py-2.5">
            <p className="text-sm text-slate-600">
              {missing.length > 0 ? t.schedules.window.others(here) : t.schedules.window.everyone(here)}
            </p>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${attendanceTone('present')}`}>
              {attendanceLabel(t, 'present')}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

interface Props {
  courseId: string;
  lessons: LessonRef[];
  onClose: () => void;
  onMove?: (lesson: CalendarLessonDto) => void;
}

/**
 * Tap a date: see who came, or mark it. Students come from the group as it was
 * on that date. A date with two lessons lets you pick between them first.
 */
export function AttendanceWindow({ courseId, lessons, onClose, onMove }: Props) {
  const { t } = useI18n();
  const can = useCan();
  const refresh = useRefresh(ATTENDANCE_KEYS);
  const [active, setActive] = useState(0);
  const ref = lessons[active] ?? lessons[0];
  const { data: detail, isLoading } = useLessonDetail(courseId, ref.sessionId, ref.originalDate);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Draft>({});
  const [saving, setSaving] = useState(false);
  const [charging, setCharging] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canMark = can('groups.attendance', 'myLessons.attendance');
  const { user } = useAuth();

  // Switching a missed lesson's money side on a register already taken: saved at
  // once, shown from the save's own answer, while bills and debtors catch up.
  const queryClient = useQueryClient();
  const charge = async (studentId: string, charged: boolean) => {
    setCharging(studentId);
    setError(null);
    try {
      const saved = await schedulesApi.setCharge(courseId, ref.sessionId, ref.originalDate, { studentId, charged });
      queryClient.setQueryData(qk.courses.lesson(courseId, ref.sessionId, ref.originalDate), saved.lesson);
      void refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.schedules.saveFailed);
    } finally {
      setCharging(null);
    }
  };

  // A fresh register whenever a different lesson loads, or a save comes back.
  const identity = detail ? `${detail.lesson.sessionId}|${detail.lesson.originalDate}|${detail.recordedAt ?? ''}` : '';
  useEffect(() => {
    if (detail) setDraft(draftOf(detail));
    setEditing(false);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `identity` is what a new register means
  }, [identity]);

  const save = async () => {
    if (!detail) return;
    setSaving(true);
    setError(null);
    try {
      await schedulesApi.saveAttendance(courseId, ref.sessionId, ref.originalDate, {
        entries: detail.students.flatMap((s) =>
          draft[s.studentId]
            ? [
                {
                  studentId: s.studentId,
                  status: draft[s.studentId].status,
                  reason: draft[s.studentId].reason || null,
                  ...(detail.canCharge ? { charged: draft[s.studentId].charged } : {}),
                },
              ]
            : [],
        ),
      });
      await refresh();
      setEditing(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.schedules.saveFailed);
      // Refused because the group changed under it (a student stopped in the
      // meantime, say): read the lesson again. The marks already made stay.
      if (err instanceof ApiError) {
        void queryClient.invalidateQueries({ queryKey: qk.courses.lesson(courseId, ref.sessionId, ref.originalDate) });
      }
    } finally {
      setSaving(false);
    }
  };

  const lesson = detail?.lesson;
  const title = lesson
    ? `${weekdayLabel(t, weekdayOf(lesson.date))}, ${formatDayMonth(lesson.date)}`
    : formatDayMonth(ref.originalDate);
  const subtitle = lesson
    ? [`${lesson.startTime}–${lesson.endTime}`, lesson.roomName, lesson.teacherName].filter(Boolean).join(' · ')
    : '';

  const future = lesson?.state === 'upcoming';
  const taken = lesson?.state === 'taken';
  // A teacher account's register closes at 21:00 on the lesson's day (the
  // owner's decision of 2026-12-12); the server says so, and refuses a save.
  const closed = detail?.attendanceClosed === true;
  const mayMark = canMark && !closed;
  // Everyone in the group is stopped for an unpaid fee: nobody to mark, nothing to save.
  const stopped = detail?.stoppedStudents ?? [];
  const allStopped = detail?.students.length === 0 && stopped.length > 0;
  const showRegister = Boolean(detail) && !allStopped && !future && mayMark && (!taken || editing);
  const closesToday =
    !closed && !future && lesson?.date === detail?.today && user?.role === 'teacher' && detail?.attendanceClosesAt;

  const counts = { present: 0, absent: 0, late: 0, excused: 0 };
  for (const { studentId } of detail?.students ?? []) if (draft[studentId]) counts[draft[studentId].status]++;

  // Attendance fixes a lesson on its date. An upcoming schedule is edited whole,
  // and an ended one is a record, so neither offers a move.
  const movable =
    Boolean(onMove) &&
    lesson !== undefined &&
    !taken &&
    (detail?.scheduleStatus === 'running' || (detail?.scheduleStatus === 'ended' && (future || lesson.state === 'today')));

  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      leading={lesson && <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dotClass(lesson.color)}`} />}
      badge={lesson?.date === detail?.today ? t.schedules.today : undefined}
      size="lg"
    >
      {lessons.length > 1 && (
        <div className="mb-4 flex flex-wrap gap-2">
          {lessons.map((other, i) => (
            <button
              key={`${other.sessionId}|${other.originalDate}`}
              type="button"
              onClick={() => setActive(i)}
              className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm transition ${
                i === active ? 'border-sky-500 bg-sky-50 text-sky-700' : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${dotClass(other.color)}`} />
              {other.startTime}–{other.endTime}
              {other.teacherName && ` · ${other.teacherName.split(' ')[0]}`}
            </button>
          ))}
        </div>
      )}

      {isLoading || !detail ? (
        <Spinner />
      ) : allStopped ? (
        <>
          <p className="mb-3 rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-600">{t.paymentStops.register.allStopped}</p>
          <StoppedRows students={stopped} />
        </>
      ) : detail.students.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">{t.schedules.window.noStudents}</p>
      ) : (
        <>
          {future && (
            <p className="mb-3 flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-600">
              <Clock size={15} className="shrink-0 text-slate-400" /> {t.schedules.window.future}
            </p>
          )}
          {closed && (
            <p className="mb-3 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
              <Lock size={15} className="mt-0.5 shrink-0" /> {t.schedules.window.closed(detail.attendanceClosesAt ?? '21:00')}
            </p>
          )}
          {closesToday && !taken && (
            <p className="mb-3 flex items-center gap-2 rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-800">
              <Clock size={15} className="shrink-0" /> {t.schedules.window.closesAt(detail.attendanceClosesAt ?? '21:00')}
            </p>
          )}
          {lesson?.moved && lesson.originalDate !== lesson.date && (
            <p className="mb-3 text-sm text-violet-700">
              {t.schedules.window.movedFrom(formatDayMonth(lesson.originalDate))}
              {lesson.reason ? ` · ${lesson.reason}` : ''}
            </p>
          )}

          {showRegister && (
            <>
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-slate-600">
                  <b className="text-emerald-600">{counts.present}</b> {t.school.attendance.statuses.present.toLowerCase()}
                  {' · '}
                  <b className="text-rose-600">{counts.absent}</b> {t.school.attendance.statuses.absent.toLowerCase()}
                  {' · '}
                  <b className="text-amber-600">{counts.late}</b> {t.school.attendance.statuses.late.toLowerCase()}
                  {' · '}
                  <b className="text-sky-600">{counts.excused}</b> {t.school.attendance.statuses.excused.toLowerCase()}
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    setDraft(
                      Object.fromEntries(
                        detail.students.map((s) => [s.studentId, { status: 'present' as const, reason: '', charged: null }]),
                      ),
                    )
                  }
                >
                  <CheckCircle2 size={15} /> {t.school.attendance.markAllPresent}
                </Button>
              </div>
              <Register detail={detail} draft={draft} onChange={setDraft} />
            </>
          )}

          {!showRegister && taken && <Summary detail={detail} onCharge={(id, c) => void charge(id, c)} charging={charging} />}

          {/* Not taken, and either still to come or not this person's to mark: who is on it. */}
          {!showRegister && !taken && (
            <>
              {!future && !mayMark && (
                <p className="mb-2 text-sm text-slate-500">{t.school.attendance.notTaken}</p>
              )}
              <div className="divide-y divide-slate-100">
                {detail.students.map((student) => (
                  <p key={student.studentId} className="py-2 text-sm text-slate-700">{student.fullName}</p>
                ))}
              </div>
            </>
          )}

          <StoppedRows students={stopped} />

          {error && <p className="mt-3 text-sm text-rose-600">{error}</p>}
        </>
      )}

      {detail && (
        <div className="sticky bottom-0 -mx-6 -mb-5 mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-white px-6 py-3">
          <div>
            {movable && lesson && onMove && (
              <Button variant="ghost" size="sm" onClick={() => onMove(lesson)}>
                <ArrowRight size={15} /> {t.schedules.move.title}
              </Button>
            )}
            {taken && (
              <p className="flex items-center gap-1.5 text-xs text-slate-500">
                <Lock size={13} /> {t.schedules.window.locked}
              </p>
            )}
          </div>
          <div className="flex gap-2">
            {showRegister ? (
              <>
                <Button variant="secondary" onClick={() => (editing ? setEditing(false) : onClose())}>
                  {t.common.cancel}
                </Button>
                <Button onClick={() => void save()} disabled={saving || detail.students.length === 0}>
                  {saving ? t.common.saving : t.school.attendance.save}
                </Button>
              </>
            ) : taken && mayMark ? (
              <Button variant="secondary" onClick={() => setEditing(true)}>
                <Pencil size={15} /> {t.common.edit}
              </Button>
            ) : (
              <Button variant="secondary" onClick={onClose}>
                {t.common.close}
              </Button>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
