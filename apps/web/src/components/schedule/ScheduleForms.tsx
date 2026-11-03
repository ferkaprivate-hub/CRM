import { useMemo, useState, type ReactNode } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, ChevronLeft, ChevronRight, Info, Lock, Plus, X } from 'lucide-react';
import { addMonths } from '@edu/core';
import type {
  CalendarLessonDto,
  CourseDto,
  CourseSessionInput,
  PlannedLessonDto,
  RoomDto,
  ScheduleConflictDto,
  ScheduleDto,
  TeacherDto,
} from '@edu/contracts';
import { schedulesApi } from '@/api/schedules';
import { ApiError } from '@/api/http';
import { Button, Input, Select } from '@/components/ui';
import { useI18n } from '@/i18n';
import { formatDayMonth, formatMonth } from '@/lib/format';
import { clashText, dotClass, roomsOf, scheduleTitle, weekdayOf } from '@/lib/schedule';
import { scheduleSummary, shortDay } from '@/lib/sessions';
import { useRefresh } from '@/queries/hooks';
import { SCHEDULE_KEYS, qk } from '@/queries/keys';
import { useDebounced } from '@/queries/schedules';
import { CalendarGrid, type CalendarItem } from './CalendarGrid';
import { WeeklyPlanInput } from './WeeklyPlanInput';

const toSlots = (schedule: ScheduleDto): CourseSessionInput[] =>
  schedule.slots.map((s) => ({ dayOfWeek: s.dayOfWeek, startTime: s.startTime, endTime: s.endTime, roomId: s.roomId }));

const teacherLabel = (teacher: TeacherDto) => `${teacher.firstName} ${teacher.lastName}`.trim();

const errorText = (error: unknown): string | null => (error instanceof ApiError ? error.message : null);

/** A check is about right now, so nothing is kept once the form moves on. */
const LIVE_CHECK = { retry: false, staleTime: 0, gcTime: 0, placeholderData: keepPreviousData } as const;

const slotsReady = (slots: CourseSessionInput[]) => slots.length > 0 && slots.every((s) => s.startTime && s.endTime);

const dayAfter = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** The whole of a form: its fields on the left, what they would do on the right. */
function FormShell({
  title,
  subtitle,
  onBack,
  aside,
  footer,
  children,
}: {
  title: string;
  subtitle?: string;
  onBack: () => void;
  aside: ReactNode;
  footer: ReactNode;
  children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div className="flex min-h-full flex-col lg:flex-row">
      <div className="flex min-w-0 flex-1 flex-col p-5">
        <button type="button" onClick={onBack} className="mb-3 flex items-center gap-1.5 self-start text-sm text-slate-500 transition hover:text-slate-900">
          <ArrowLeft size={15} /> {t.schedules.backToList}
        </button>
        <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
        {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
        <div className="mt-4 flex-1 space-y-4">{children}</div>
        <div className="mt-6 flex justify-end gap-2">{footer}</div>
      </div>
      <aside className="w-full shrink-0 border-t border-slate-200 bg-slate-50 p-5 lg:w-80 lg:border-l lg:border-t-0">{aside}</aside>
    </div>
  );
}

function TeacherSelect({
  teachers,
  value,
  onChange,
}: {
  teachers: TeacherDto[];
  value: string | null;
  onChange: (id: string | null) => void;
}) {
  const { t } = useI18n();
  return (
    <Select label={t.common.teacher} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">{t.groups.noTeacher}</option>
      {teachers.map((teacher) => (
        <option key={teacher.id} value={teacher.id}>{teacherLabel(teacher)}</option>
      ))}
    </Select>
  );
}

/** Whether the proposal is free, or what it collides with. */
function ClashNotice({
  conflicts,
  checking,
  error,
  freeText,
}: {
  conflicts: ScheduleConflictDto[] | undefined;
  checking: boolean;
  error: string | null;
  freeText: string;
}) {
  const { t } = useI18n();
  if (error) {
    return (
      <div className="flex gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
        <AlertTriangle size={16} className="mt-0.5 shrink-0" />
        <p>{error}</p>
      </div>
    );
  }
  if (!conflicts) return checking ? <p className="text-sm text-slate-500">{t.schedules.checking}</p> : null;
  if (conflicts.length === 0) {
    return (
      <div className="flex gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">
        <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
        <p>{freeText}</p>
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
      <p className="flex items-center gap-2 font-semibold">
        <AlertTriangle size={16} className="shrink-0" /> {t.schedules.cannotSave}
      </p>
      <ul className="mt-1 space-y-1">
        {conflicts.map((conflict, i) => (
          <li key={i}>{clashText(t, conflict)}</li>
        ))}
      </ul>
    </div>
  );
}

/** The calendar a set of planned lessons will form, one month at a time. */
function PlannedCalendar({ lessons, color }: { lessons: PlannedLessonDto[]; color: number }) {
  const [offset, setOffset] = useState(0);
  const first = lessons[0]?.date.slice(0, 7);
  const last = lessons[lessons.length - 1]?.date.slice(0, 7);
  if (!first || !last) return null;

  const stepped = addMonths(first, offset);
  const month = stepped > last ? last : stepped < first ? first : stepped;
  const items: CalendarItem[] = lessons
    .filter((lesson) => lesson.date.slice(0, 7) === month)
    .map((lesson) => ({
      date: lesson.date,
      color,
      startTime: lesson.startTime,
      state: 'upcoming',
      attendance: null,
      movedFrom: null,
      movedTo: null,
    }));

  return (
    <div className="mt-4">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" disabled={month <= first} onClick={() => setOffset(offset - 1)} className="rounded p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30">
          <ChevronLeft size={15} />
        </button>
        <p className="text-sm font-semibold text-slate-900">{formatMonth(month)}</p>
        <button type="button" disabled={month >= last} onClick={() => setOffset(offset + 1)} className="rounded p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30">
          <ChevronRight size={15} />
        </button>
      </div>
      <CalendarGrid items={items} today="" />
    </div>
  );
}

interface Common {
  course: CourseDto;
  teachers: TeacherDto[];
  rooms: RoomDto[];
  onBack: () => void;
}

// ── Add, and edit an upcoming one ───────────────────────────────────────────

/**
 * The same form adds a schedule and rewrites one that has not started. Nothing
 * depends on an upcoming schedule, so it can change as often as anyone likes.
 */
export function ScheduleForm({
  course,
  teachers,
  rooms,
  onBack,
  editing,
  today,
  onSaved,
}: Common & { editing: ScheduleDto | null; today: string; onSaved: (schedule: ScheduleDto) => void }) {
  const { t } = useI18n();
  const refresh = useRefresh(SCHEDULE_KEYS);

  // A new schedule starts today, or when the group does if that is later.
  const firstDay = course.startDate && course.startDate > today ? course.startDate : today;
  const [teacherId, setTeacherId] = useState<string | null>(editing ? editing.teacherId : course.teacherId);
  const [startDate, setStartDate] = useState(editing?.startDate ?? firstDay);
  const [endDate, setEndDate] = useState(editing ? (editing.endDate ?? '') : (course.endDate ?? ''));
  const [slots, setSlots] = useState<CourseSessionInput[]>(editing ? toSlots(editing) : []);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const input = useMemo(
    () => ({ teacherId, startDate, endDate: endDate || null, slots }),
    [teacherId, startDate, endDate, slots],
  );
  const settled = useDebounced(input);
  const ready = Boolean(settled.startDate) && slotsReady(settled.slots);
  const preview = useQuery({
    queryKey: qk.schedulePreview(course.id, { editing: editing?.id ?? null, ...settled }),
    queryFn: () => schedulesApi.preview(course.id, settled, editing?.id),
    enabled: ready,
    ...LIVE_CHECK,
  });
  const data = ready && !preview.isError ? preview.data : undefined;
  const upToDate = settled === input && !preview.isFetching;
  const blocked = !data || !upToDate || data.conflicts.length > 0 || data.lessonCount === 0;

  const save = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      const saved = editing
        ? await schedulesApi.update(course.id, editing.id, input)
        : await schedulesApi.create(course.id, input);
      await refresh();
      onSaved(saved);
    } catch (err) {
      setSaveError(errorText(err) ?? t.schedules.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormShell
      title={editing ? t.schedules.editTitle : t.schedules.newTitle}
      onBack={onBack}
      aside={
        <>
          <p className="text-sm font-semibold text-slate-900">{t.schedules.result}</p>
          {data ? (
            <>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {data.lessonCount === null ? t.schedules.noEnd : `${data.lessonCount} ${t.schedules.lessonsWord(data.lessonCount)}`}
              </p>
              {data.first && (
                <p className="mt-1 text-sm text-slate-600">
                  {t.schedules.first}: {shortDay(t, weekdayOf(data.first))}, {formatDayMonth(data.first)}
                </p>
              )}
              {data.last && (
                <p className="text-sm text-slate-600">
                  {t.schedules.last}: {shortDay(t, weekdayOf(data.last))}, {formatDayMonth(data.last)}
                </p>
              )}
            </>
          ) : (
            !preview.isError && <p className="mt-1 text-sm text-slate-500">{t.schedules.addLessonsHint}</p>
          )}
          <div className="mt-3">
            <ClashNotice
              conflicts={data?.conflicts}
              checking={ready && preview.isFetching}
              error={ready ? errorText(preview.error) : null}
              freeText={t.schedules.free}
            />
          </div>
          {data && <PlannedCalendar lessons={data.lessons} color={editing?.color ?? 0} />}
        </>
      }
      footer={
        <>
          <Button variant="secondary" onClick={onBack}>{t.common.cancel}</Button>
          <Button onClick={() => void save()} disabled={blocked || saving}>
            {saving ? t.common.saving : editing ? t.common.saveChanges : t.schedules.save}
          </Button>
        </>
      }
    >
      {editing && (
        <p className="flex items-start gap-2 rounded-xl bg-sky-50 p-3 text-sm text-sky-700">
          <Info size={16} className="mt-0.5 shrink-0" /> {t.schedules.notStartedNote}
        </p>
      )}
      <TeacherSelect teachers={teachers} value={teacherId} onChange={setTeacherId} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input label={t.groups.startDate} type="date" required value={startDate} min={course.startDate ?? undefined} max={course.endDate ?? undefined} onChange={(e) => setStartDate(e.target.value)} />
        <Input label={t.groups.endDate} type="date" value={endDate} min={startDate} max={course.endDate ?? undefined} onChange={(e) => setEndDate(e.target.value)} />
      </div>
      <WeeklyPlanInput value={slots} onChange={setSlots} rooms={rooms} officeId={course.officeId} />
      {saveError && <p className="text-sm text-rose-600">{saveError}</p>}
    </FormShell>
  );
}

// ── Change a whole schedule, from a date ────────────────────────────────────

/** New days, hours, rooms or teacher from a chosen date. Everything before it stays as it happened. */
export function ChangeScheduleForm({
  course,
  teachers,
  rooms,
  onBack,
  schedule,
  today,
  onSaved,
}: Common & { schedule: ScheduleDto; today: string; onSaved: (schedule: ScheduleDto) => void }) {
  const { t } = useI18n();
  const refresh = useRefresh(SCHEDULE_KEYS);

  const earliest = schedule.lastAttendanceDate ? dayAfter(schedule.lastAttendanceDate) : schedule.startDate;
  const [fromDate, setFromDate] = useState(today > earliest ? today : earliest);
  const [endDate, setEndDate] = useState(schedule.endDate ?? '');
  const [teacherId, setTeacherId] = useState<string | null>(schedule.teacherId);
  const [slots, setSlots] = useState<CourseSessionInput[]>(toSlots(schedule));
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const input = useMemo(
    () => ({ fromDate, teacherId, endDate: endDate || null, slots }),
    [fromDate, teacherId, endDate, slots],
  );
  const settled = useDebounced(input);
  const ready = Boolean(settled.fromDate) && slotsReady(settled.slots);
  const preview = useQuery({
    queryKey: qk.schedulePreview(course.id, { changing: schedule.id, ...settled }),
    queryFn: () => schedulesApi.previewChange(course.id, schedule.id, settled),
    enabled: ready,
    ...LIVE_CHECK,
  });
  const data = ready && !preview.isError ? preview.data : undefined;
  const upToDate = settled === input && !preview.isFetching;

  // Same teacher and lessons: only the end date moves, so "from when" means nothing.
  const onlyEnd =
    teacherId === schedule.teacherId &&
    JSON.stringify(slots.map((s) => ({ ...s, roomId: s.roomId ?? null }))) === JSON.stringify(toSlots(schedule));
  const unchanged = onlyEnd && (endDate || null) === schedule.endDate;
  const blocked = !data || !upToDate || data.conflicts.length > 0 || unchanged;

  const save = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      const saved = await schedulesApi.change(course.id, schedule.id, input);
      await refresh();
      onSaved(saved);
    } catch (err) {
      setSaveError(errorText(err) ?? t.schedules.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  const newRooms = [...new Set(slots.flatMap((s) => rooms.filter((r) => r.id === s.roomId).map((r) => r.name)))].join(', ');
  const newTeacher = teachers.find((x) => x.id === teacherId);
  const after = scheduleSummary(t, slots).join(' · ');

  return (
    <FormShell
      title={t.schedules.change.title}
      subtitle={`${t.schedules.change.current}: ${scheduleTitle(t, schedule.slots)}${schedule.teacherName ? ` · ${schedule.teacherName}` : ''}`}
      onBack={onBack}
      aside={
        <>
          <p className="text-sm font-semibold text-slate-900">{t.schedules.change.whatChanges}</p>
          <div className="mt-2 rounded-xl border border-slate-200 bg-white p-3 text-sm">
            <p className="text-xs text-slate-400">{t.schedules.change.before}</p>
            <p className="text-slate-500 line-through">{scheduleTitle(t, schedule.slots)}</p>
            <p className="text-slate-500">{[schedule.teacherName, roomsOf(schedule.slots)].filter(Boolean).join(' · ')}</p>
            <p className="mt-2 text-xs text-slate-400">
              {onlyEnd ? t.schedules.change.onlyEnd : t.schedules.change.fromLabel(fromDate ? formatDayMonth(fromDate) : '—')}
            </p>
            <p className="font-medium text-slate-900">{after}</p>
            <p className="text-slate-600">{[newTeacher ? teacherLabel(newTeacher) : null, newRooms].filter(Boolean).join(' · ')}</p>
          </div>

          {data && !unchanged && (
            <ul className="mt-3 space-y-2 text-sm text-slate-700">
              <li className="flex gap-2">
                <Lock size={15} className="mt-0.5 shrink-0 text-slate-400" />
                <span>{t.schedules.change.kept(data.keptCount)}</span>
              </li>
              {data.removedCount !== 0 && (
                <li className="flex gap-2">
                  <X size={15} className="mt-0.5 shrink-0 text-rose-500" />
                  <span>{data.removedCount === null ? t.schedules.change.removedOpen : t.schedules.change.removed(data.removedCount)}</span>
                </li>
              )}
              {data.lessonCount !== 0 && (
                <li className="flex gap-2">
                  <Plus size={15} className="mt-0.5 shrink-0 text-emerald-500" />
                  <span>{data.lessonCount === null ? t.schedules.change.addedOpen : t.schedules.change.added(data.lessonCount)}</span>
                </li>
              )}
              {data.movedKept.length > 0 && (
                <li className="flex gap-2">
                  <ArrowRight size={15} className="mt-0.5 shrink-0 text-violet-500" />
                  <span>{t.schedules.change.movedKept(data.movedKept.length, data.movedKept.map(formatDayMonth).join(', '))}</span>
                </li>
              )}
            </ul>
          )}
          {!unchanged && (
            <div className="mt-3">
              <ClashNotice
                conflicts={data?.conflicts}
                checking={ready && preview.isFetching}
                error={ready ? errorText(preview.error) : null}
                freeText={t.schedules.freeAll}
              />
            </div>
          )}
        </>
      }
      footer={
        <>
          <Button variant="secondary" onClick={onBack}>{t.common.cancel}</Button>
          <Button onClick={() => void save()} disabled={blocked || saving}>
            {saving ? t.common.saving : t.schedules.change.title}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          label={t.schedules.change.from}
          type="date"
          required
          disabled={onlyEnd}
          value={fromDate}
          min={earliest}
          onChange={(e) => setFromDate(e.target.value)}
        />
        <Input label={t.groups.endDate} type="date" value={endDate} max={course.endDate ?? undefined} onChange={(e) => setEndDate(e.target.value)} />
      </div>
      {schedule.lastAttendanceDate && (
        <p className="text-xs text-slate-500">{t.schedules.change.attendanceUntil(formatDayMonth(schedule.lastAttendanceDate))}</p>
      )}
      <TeacherSelect teachers={teachers} value={teacherId} onChange={setTeacherId} />
      <WeeklyPlanInput value={slots} onChange={setSlots} rooms={rooms} officeId={course.officeId} />
      {saveError && <p className="text-sm text-rose-600">{saveError}</p>}
    </FormShell>
  );
}

// ── Move one lesson ─────────────────────────────────────────────────────────

/** One lesson to another date or time. Every other lesson stays where it is. */
export function MoveLessonForm({
  course,
  teachers,
  rooms,
  onBack,
  lesson,
  onSaved,
}: Common & { lesson: CalendarLessonDto; onSaved: () => void }) {
  const { t } = useI18n();
  const refresh = useRefresh(SCHEDULE_KEYS);
  const [date, setDate] = useState(lesson.date);
  const [startTime, setStartTime] = useState(lesson.startTime);
  const [endTime, setEndTime] = useState(lesson.endTime);
  const [roomId, setRoomId] = useState<string | null>(lesson.roomId);
  const [teacherId, setTeacherId] = useState<string | null>(lesson.teacherId);
  const [reason, setReason] = useState(lesson.reason ?? '');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const input = useMemo(
    () => ({ date, startTime, endTime, roomId, teacherId, reason: reason.trim() || null }),
    [date, startTime, endTime, roomId, teacherId, reason],
  );
  const settled = useDebounced(input);
  const ready = Boolean(settled.date && settled.startTime && settled.endTime);
  const unchanged =
    date === lesson.date &&
    startTime === lesson.startTime &&
    endTime === lesson.endTime &&
    roomId === lesson.roomId &&
    teacherId === lesson.teacherId;

  const check = useQuery({
    queryKey: qk.schedulePreview(course.id, {
      moving: `${lesson.sessionId}|${lesson.originalDate}`,
      date: settled.date,
      startTime: settled.startTime,
      endTime: settled.endTime,
      roomId: settled.roomId,
      teacherId: settled.teacherId,
    }),
    queryFn: () => schedulesApi.checkMove(course.id, lesson.sessionId, lesson.originalDate, settled),
    enabled: ready && !unchanged,
    ...LIVE_CHECK,
  });
  const conflicts = ready && !unchanged && !check.isError ? check.data?.conflicts : undefined;
  const upToDate = settled === input && !check.isFetching;
  const blocked = unchanged || !conflicts || conflicts.length > 0 || !upToDate;

  const save = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      await schedulesApi.move(course.id, lesson.sessionId, lesson.originalDate, input);
      await refresh();
      onSaved();
    } catch (err) {
      setSaveError(errorText(err) ?? t.schedules.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  const available = course.officeId ? rooms.filter((r) => r.officeId === course.officeId) : rooms;
  const leaves = date !== lesson.date;
  const previewItems: CalendarItem[] = date
    ? [
        ...(leaves
          ? [{ date: lesson.date, color: lesson.color, startTime: '', state: 'movedAway' as const, attendance: null, movedFrom: null, movedTo: date }]
          : []),
        {
          date,
          color: lesson.color,
          startTime,
          state: 'upcoming' as const,
          attendance: null,
          movedFrom: leaves ? lesson.date : null,
          movedTo: null,
        },
      ]
    : [];

  return (
    <FormShell
      title={t.schedules.move.title}
      onBack={onBack}
      aside={
        <>
          <p className="text-sm font-semibold text-slate-900">{t.schedules.move.onCalendar}</p>
          <div className="mt-2">
            <CalendarGrid items={previewItems} today="" />
          </div>
          <div className="mt-3">
            {!unchanged && (
              <ClashNotice
                conflicts={conflicts}
                checking={ready && check.isFetching}
                error={ready ? errorText(check.error) : null}
                freeText={t.schedules.free}
              />
            )}
          </div>
        </>
      }
      footer={
        <>
          <Button variant="secondary" onClick={onBack}>{t.common.cancel}</Button>
          <Button onClick={() => void save()} disabled={blocked || saving}>
            {saving ? t.common.saving : t.schedules.move.title}
          </Button>
        </>
      }
    >
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
        <p className="text-xs text-slate-400">{t.schedules.move.current}</p>
        <p className="mt-0.5 flex items-center gap-2 text-sm font-semibold text-slate-900">
          <span className={`h-2 w-2 rounded-full ${dotClass(lesson.color)}`} />
          {shortDay(t, weekdayOf(lesson.date))}, {formatDayMonth(lesson.date)} · {lesson.startTime}–{lesson.endTime}
        </p>
        <p className="mt-0.5 text-sm text-slate-500">{[lesson.roomName, lesson.teacherName].filter(Boolean).join(' · ')}</p>
      </div>
      <p className="text-sm font-medium text-slate-700">{t.schedules.move.newTime}</p>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="col-span-2 sm:col-span-1">
          <Input label={t.schedules.move.date} type="date" required value={date} min={course.startDate ?? undefined} max={course.endDate ?? undefined} onChange={(e) => setDate(e.target.value)} />
        </div>
        <Input label={t.groups.from} type="time" required value={startTime} onChange={(e) => setStartTime(e.target.value)} />
        <Input label={t.groups.to} type="time" required value={endTime} onChange={(e) => setEndTime(e.target.value)} />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Select label={t.groups.room} value={roomId ?? ''} onChange={(e) => setRoomId(e.target.value || null)}>
          <option value="">{t.groups.noRoom}</option>
          {available.map((room) => (
            <option key={room.id} value={room.id}>{room.name}</option>
          ))}
        </Select>
        <TeacherSelect teachers={teachers} value={teacherId} onChange={setTeacherId} />
      </div>
      <Input label={t.schedules.move.reason} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
      {saveError && <p className="text-sm text-rose-600">{saveError}</p>}
    </FormShell>
  );
}
