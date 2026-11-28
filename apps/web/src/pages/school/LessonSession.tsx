import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, ClipboardList, GraduationCap, Info, Lock, UserCheck } from 'lucide-react';
import type { AttendanceStatus } from '@edu/contracts';
import { schoolApi } from '@/api/school';
import { ApiError } from '@/api/http';
import { Button, EmptyState, Input, PageHeader, Select, Spinner, Textarea } from '@/components/ui';
import { useI18n } from '@/i18n';
import { formatDate } from '@/lib/format';
import {
  ATTENDANCE_VALUES,
  GRADE_VALUES,
  attendanceInitial,
  attendanceLabel,
  attendanceTone,
  gradeTone,
  lessonTypeLabel,
  studentNumber,
} from '@/lib/school';
import { useLessonSession, useLessonTypes } from '@/queries/school';
import { useRefresh } from '@/queries/hooks';
import { SCHOOL_KEYS } from '@/queries/keys';
import { useCan } from '@/lib/permissions';

type Tab = 'attendance' | 'grades' | 'info';

/**
 * One lesson, open.
 *
 * The three tabs are three independent jobs. Attendance is finished during the
 * lesson and says so; grades may be entered now, this evening or next week,
 * and saving one never touches the other. Both stay editable while the grading
 * period is open — a correction is a normal event, not an exception.
 */
export function LessonSession() {
  const can = useCan();
  const { t } = useI18n();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  // Opened from a group's calendar, it goes back there rather than to the journal.
  const backTo = (useLocation().state as { backTo?: string } | null)?.backTo;
  const refresh = useRefresh(SCHOOL_KEYS);
  const { data: session, isLoading } = useLessonSession(id);
  const { data: lessonTypes } = useLessonTypes();
  const [tab, setTab] = useState<Tab>('attendance');

  if (isLoading) return <Spinner />;
  if (!session) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <EmptyState
          icon={<ClipboardList size={32} />}
          title={t.school.session.notFound}
          description={t.school.session.notFoundBody}
        />
      </div>
    );
  }

  const tabs: { key: Tab; label: string; icon: JSX.Element; done?: boolean }[] = [
    { key: 'attendance', label: t.school.session.tabs.attendance, icon: <UserCheck size={16} />, done: session.attendanceDone },
    { key: 'grades', label: t.school.session.tabs.grades, icon: <GraduationCap size={16} />, done: session.gradesDone },
    { key: 'info', label: t.school.session.tabs.info, icon: <Info size={16} /> },
  ];

  return (
    <div>
      <button
        type="button"
        onClick={() => navigate(backTo ?? '/school/journal')}
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 transition hover:text-slate-800"
      >
        <ArrowLeft size={16} /> {backTo ? t.school.week.backToGroup : t.school.session.back}
      </button>

      <PageHeader
        title={`${session.subjectName} · ${session.className}`}
        subtitle={[
          formatDate(session.date),
          session.startTime && session.endTime ? `${session.startTime}–${session.endTime}` : '',
          session.room ?? '',
          lessonTypeLabel(t, session),
          session.gradingPeriodName ?? '',
        ]
          .filter(Boolean)
          .join(' · ')}
      />

      {!session.canEdit && (
        <div className="mb-4 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
          <Lock size={18} className="mt-0.5 shrink-0 text-amber-600" />
          <div>
            <p className="text-sm font-medium text-amber-800">
              {session.date > new Date().toISOString().slice(0, 10)
                ? t.school.session.future
                : t.school.session.readOnly}
            </p>
            <p className="text-sm text-amber-700">
              {session.date > new Date().toISOString().slice(0, 10)
                ? t.school.session.futureBody
                : t.school.session.readOnlyBody}
            </p>
          </div>
        </div>
      )}

      {session.status === 'cancelled' && (
        <p className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {t.school.session.cancelled}
        </p>
      )}

      <div className="mb-4 flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
        {tabs.map((x) => (
          <button
            key={x.key}
            type="button"
            onClick={() => setTab(x.key)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
              tab === x.key ? 'bg-sky-50 text-sky-700' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {x.icon}
            {x.label}
            {x.done && <CheckCircle2 size={14} className="text-emerald-600" />}
          </button>
        ))}
      </div>

      {/* A role that may only look gets the same screens with nothing pressable:
          a disabled fieldset turns off every input and button inside it. */}
      <fieldset disabled={!can('journal.update')} className="m-0 min-w-0 border-0 p-0">
        {tab === 'attendance' && <AttendanceTab session={session} onSaved={refresh} />}
        {tab === 'info' && <InfoTab session={session} lessonTypes={lessonTypes ?? []} onSaved={refresh} />}
      </fieldset>
      <fieldset disabled={!can('grades.create')} className="m-0 min-w-0 border-0 p-0">
        {tab === 'grades' && <GradesTab session={session} onSaved={refresh} />}
      </fieldset>
    </div>
  );
}

type Session = NonNullable<ReturnType<typeof useLessonSession>['data']>;

/** The register: one row per student, four states, an optional reason. */
function AttendanceTab({ session, onSaved }: { session: Session; onSaved: () => Promise<void> }) {
  const { t } = useI18n();
  const [marks, setMarks] = useState<Record<string, { status: AttendanceStatus; reason: string }>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset whenever the lesson reloads, so a save never leaves stale edits behind.
  useEffect(() => {
    const next: Record<string, { status: AttendanceStatus; reason: string }> = {};
    for (const s of session.students) {
      next[s.studentId] = {
        status: s.attendance?.status ?? 'present',
        reason: s.attendance?.reason ?? '',
      };
    }
    setMarks(next);
  }, [session]);

  const counts = useMemo(() => {
    const out: Record<AttendanceStatus, number> = { present: 0, absent: 0, late: 0, excused: 0 };
    for (const s of session.students) if (s.attendance) out[s.attendance.status] += 1;
    return out;
  }, [session]);

  const save = async (complete?: boolean) => {
    setSaving(true);
    setError(null);
    try {
      await schoolApi.saveAttendance(session.id, {
        entries: session.students.map((s) => ({
          studentId: s.studentId,
          status: marks[s.studentId]?.status ?? 'present',
          reason: marks[s.studentId]?.reason || null,
        })),
        ...(complete === undefined ? {} : { complete }),
      });
      await onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.school.session.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  const markAllPresent = () => {
    setMarks((current) => {
      const next = { ...current };
      for (const s of session.students) {
        if (!s.attendance) next[s.studentId] = { status: 'present', reason: '' };
      }
      return next;
    });
  };

  if (session.students.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <EmptyState icon={<UserCheck size={32} />} title={t.school.attendance.title} description={t.school.session.noStudents} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {ATTENDANCE_VALUES.map((status) => (
            <span
              key={status}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${attendanceTone(status)}`}
            >
              {attendanceLabel(t, status)} {counts[status]}
            </span>
          ))}
        </div>
        {session.canEdit && (
          <Button variant="secondary" size="sm" onClick={markAllPresent}>
            <UserCheck size={15} /> {t.school.attendance.markAllPresent}
          </Button>
        )}
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem]">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="px-5 py-3">{t.school.reports.student}</th>
                <th className="px-3 py-3">{t.school.attendance.title}</th>
                <th className="px-5 py-3">{t.school.attendance.reason}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {session.students.map((s) => {
                const mark = marks[s.studentId] ?? { status: 'present' as AttendanceStatus, reason: '' };
                return (
                  <tr key={s.studentId}>
                    <td className="px-5 py-3">
                      <p className="font-medium text-slate-900">{s.fullName}</p>
                      <p className="text-xs text-slate-400">{studentNumber(s.studentNumber)}</p>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex gap-1">
                        {ATTENDANCE_VALUES.map((status) => (
                          <button
                            key={status}
                            type="button"
                            title={attendanceLabel(t, status)}
                            disabled={!session.canEdit}
                            onClick={() =>
                              setMarks((current) => ({
                                ...current,
                                [s.studentId]: { status, reason: current[s.studentId]?.reason ?? '' },
                              }))
                            }
                            className={`h-8 w-9 rounded-lg text-sm font-semibold ring-1 ring-inset transition disabled:opacity-60 ${
                              mark.status === status
                                ? attendanceTone(status)
                                : 'bg-white text-slate-400 ring-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            {attendanceInitial(t, status)}
                          </button>
                        ))}
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <Input
                        value={mark.reason}
                        disabled={!session.canEdit || mark.status === 'present'}
                        placeholder={t.school.attendance.reasonPlaceholder}
                        onChange={(e) =>
                          setMarks((current) => ({
                            ...current,
                            [s.studentId]: { status: current[s.studentId]?.status ?? 'present', reason: e.target.value },
                          }))
                        }
                      />
                      {s.attendance?.recordedByName && (
                        <p className="mt-1 text-xs text-slate-400">
                          {t.school.attendance.recordedBy(s.attendance.recordedByName)}
                        </p>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {error && <p className="text-sm text-rose-600">{error}</p>}

      {session.canEdit && (
        <div className="flex flex-wrap items-center justify-end gap-3">
          {session.attendanceDone ? (
            <>
              <span className="mr-auto inline-flex items-center gap-1.5 text-sm text-emerald-600">
                <CheckCircle2 size={16} /> {t.school.attendance.completed}
              </span>
              <Button variant="secondary" disabled={saving} onClick={() => save(false)}>
                {t.school.attendance.reopen}
              </Button>
              <Button disabled={saving} onClick={() => save()}>
                {saving ? t.common.saving : t.school.attendance.save}
              </Button>
            </>
          ) : (
            <>
              <Button variant="secondary" disabled={saving} onClick={() => save()}>
                {saving ? t.common.saving : t.school.attendance.save}
              </Button>
              <Button disabled={saving} onClick={() => save(true)}>
                {t.school.attendance.complete}
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** One mark per student for this lesson, of the lesson's own kind. */
function GradesTab({ session, onSaved }: { session: Session; onSaved: () => Promise<void> }) {
  const { t } = useI18n();
  const [values, setValues] = useState<Record<string, number | null>>({});
  const [comments, setComments] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const next: Record<string, number | null> = {};
    const notes: Record<string, string> = {};
    for (const s of session.students) {
      const mark = s.grades[0] ?? null;
      next[s.studentId] = mark?.value ?? null;
      notes[s.studentId] = mark?.comment ?? '';
    }
    setValues(next);
    setComments(notes);
  }, [session]);

  const save = async (complete?: boolean) => {
    setSaving(true);
    setError(null);
    try {
      await schoolApi.saveSessionGrades(session.id, {
        entries: session.students.map((s) => ({
          studentId: s.studentId,
          value: values[s.studentId] ?? null,
          comment: comments[s.studentId] || null,
        })),
        ...(complete === undefined ? {} : { complete }),
      });
      await onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.school.session.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  if (session.students.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <EmptyState icon={<GraduationCap size={32} />} title={t.school.session.tabs.grades} description={t.school.session.noStudents} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500">{t.school.session.delayedHint}</p>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem]">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="px-5 py-3">{t.school.reports.student}</th>
                <th className="px-3 py-3">{t.school.grades.value}</th>
                <th className="px-5 py-3">{t.school.grades.comment}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {session.students.map((s) => (
                <tr key={s.studentId}>
                  <td className="px-5 py-3">
                    <p className="font-medium text-slate-900">{s.fullName}</p>
                    <p className="text-xs text-slate-400">{studentNumber(s.studentNumber)}</p>
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex gap-1">
                      <button
                        type="button"
                        disabled={!session.canEdit}
                        title={t.school.session.noMark}
                        onClick={() => setValues((c) => ({ ...c, [s.studentId]: null }))}
                        className={`h-8 w-9 rounded-lg text-sm font-semibold ring-1 ring-inset transition disabled:opacity-60 ${
                          values[s.studentId] == null
                            ? 'bg-slate-100 text-slate-600 ring-slate-300'
                            : 'bg-white text-slate-400 ring-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        —
                      </button>
                      {GRADE_VALUES.map((value) => (
                        <button
                          key={value}
                          type="button"
                          disabled={!session.canEdit}
                          onClick={() => setValues((c) => ({ ...c, [s.studentId]: value }))}
                          className={`h-8 w-9 rounded-lg text-sm font-semibold ring-1 ring-inset transition disabled:opacity-60 ${
                            values[s.studentId] === value
                              ? gradeTone(value)
                              : 'bg-white text-slate-400 ring-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {value}
                        </button>
                      ))}
                    </div>
                  </td>
                  <td className="px-5 py-3">
                    <Input
                      value={comments[s.studentId] ?? ''}
                      disabled={!session.canEdit}
                      onChange={(e) => setComments((c) => ({ ...c, [s.studentId]: e.target.value }))}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {error && <p className="text-sm text-rose-600">{error}</p>}

      {session.canEdit && (
        <div className="flex flex-wrap items-center justify-end gap-3">
          {session.gradesDone && (
            <span className="mr-auto inline-flex items-center gap-1.5 text-sm text-emerald-600">
              <CheckCircle2 size={16} /> {t.school.session.gradesComplete}
            </span>
          )}
          {session.gradesDone ? (
            <>
              <Button variant="secondary" disabled={saving} onClick={() => save(false)}>
                {t.school.session.reopenGrades}
              </Button>
              <Button disabled={saving} onClick={() => save()}>
                {saving ? t.common.saving : t.school.session.saveGrades}
              </Button>
            </>
          ) : (
            <>
              <Button variant="secondary" disabled={saving} onClick={() => save()}>
                {saving ? t.common.saving : t.school.session.saveGrades}
              </Button>
              <Button disabled={saving} onClick={() => save(true)}>
                {t.school.session.finishGrades}
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** What the lesson covered, what was set, and whether it happened at all. */
function InfoTab({
  session,
  lessonTypes,
  onSaved,
}: {
  session: Session;
  lessonTypes: { id: string; name: string; code: string | null }[];
  onSaved: () => Promise<void>;
}) {
  const { t } = useI18n();
  const [form, setForm] = useState({
    topic: session.topic ?? '',
    homework: session.homework ?? '',
    notes: session.notes ?? '',
    room: session.room ?? '',
    lessonTypeId: session.lessonTypeId ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (patch: Record<string, unknown> = {}) => {
    setSaving(true);
    setError(null);
    try {
      await schoolApi.updateSession(session.id, {
        topic: form.topic || null,
        homework: form.homework || null,
        notes: form.notes || null,
        room: form.room || null,
        lessonTypeId: form.lessonTypeId || null,
        ...patch,
      });
      await onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.school.session.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <Input
        label={t.school.session.topic}
        value={form.topic}
        disabled={!session.canEdit}
        placeholder={t.school.session.topicPlaceholder}
        onChange={(e) => setForm({ ...form, topic: e.target.value })}
      />
      <Textarea
        label={t.school.session.homework}
        value={form.homework}
        rows={3}
        disabled={!session.canEdit}
        onChange={(e) => setForm({ ...form, homework: e.target.value })}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label={t.school.session.room}
          value={form.room}
          disabled={!session.canEdit}
          onChange={(e) => setForm({ ...form, room: e.target.value })}
        />
        <Select
          label={t.school.session.lessonType}
          value={form.lessonTypeId}
          disabled={!session.canEdit}
          onChange={(e) => setForm({ ...form, lessonTypeId: e.target.value })}
        >
          <option value="">—</option>
          {lessonTypes.map((type) => (
            <option key={type.id} value={type.id}>
              {lessonTypeLabel(t, { lessonTypeId: type.id, lessonTypeCode: type.code as never, lessonTypeName: type.name })}
            </option>
          ))}
        </Select>
      </div>
      <Textarea
        label={t.school.session.notes}
        value={form.notes}
        rows={3}
        disabled={!session.canEdit}
        onChange={(e) => setForm({ ...form, notes: e.target.value })}
      />
      <p className="text-xs text-slate-400">{t.school.session.notesHint}</p>

      {error && <p className="text-sm text-rose-600">{error}</p>}

      {session.canEdit && (
        <div className="flex flex-wrap justify-end gap-3">
          <Button
            variant="secondary"
            disabled={saving}
            onClick={() => save({ status: session.status === 'cancelled' ? 'held' : 'cancelled' })}
          >
            {session.status === 'cancelled' ? t.school.session.restore : t.school.session.cancel}
          </Button>
          <Button disabled={saving} onClick={() => save()}>
            {saving ? t.common.saving : t.school.session.save}
          </Button>
        </div>
      )}
    </div>
  );
}
