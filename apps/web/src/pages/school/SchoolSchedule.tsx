import { useEffect, useState, type FormEvent } from 'react';
import { CalendarDays, Printer, Trash2 } from 'lucide-react';
import type { LessonDto, RoomConflictDto, Weekday } from '@edu/contracts';
import { schoolApi } from '@/api/school';
import { ApiError } from '@/api/http';
import { Button, EmptyState, Input, Modal, PageHeader, Select, Spinner } from '@/components/ui';
import { TimetableGrid } from '@/components/school/TimetableGrid';
import { useI18n } from '@/i18n';
import { weekdayLabel } from '@/lib/school';
import {
  pickDefaultYear,
  useAcademicYears,
  useClassSubjects,
  useLessons,
  useSchoolClasses,
  useSchoolSettings,
  useTimeSlots,
} from '@/queries/school';
import { useCourses, useRefresh, useTeachers } from '@/queries/hooks';
import { SCHOOL_GROUP_KEYS, SCHOOL_KEYS } from '@/queries/keys';
import { useCan } from '@/lib/permissions';
import { ask } from '@/lib/feedback';
import { usePrint } from '@/lib/print';

/**
 * The weekly timetable of one class.
 *
 * Only subjects in the class's curriculum can be placed, and the server refuses
 * a slot that would double-book the class or the teacher — the error names the
 * clash. Weekly hours are shown against the curriculum but never block: a
 * school may deliberately run more or fewer lessons.
 *
 * It is also where a class says which group it belongs to, which is what puts these
 * lessons on the group's page.
 */
export function SchoolSchedule() {
  const can = useCan();
  const { t } = useI18n();
  const print = usePrint();
  const { data: years, isLoading: yearsLoading } = useAcademicYears();
  const [yearId, setYearId] = useState('');
  const [classId, setClassId] = useState('');
  useEffect(() => {
    if (!yearId) setYearId(pickDefaultYear(years)?.id ?? '');
  }, [years, yearId]);

  const { data: classes } = useSchoolClasses({ academicYearId: yearId });
  useEffect(() => {
    if (classes && classes.length > 0 && !classes.some((c) => c.id === classId)) setClassId(classes[0].id);
    if (classes && classes.length === 0) setClassId('');
  }, [classes, classId]);

  const { data: slots } = useTimeSlots();
  const { data: settings } = useSchoolSettings();
  const { data: lessons, isLoading } = useLessons({ classId }, Boolean(classId));
  const { data: subjects } = useClassSubjects(classId || undefined);
  const { data: teacherData } = useTeachers({ pageSize: 200 });
  const teachers = teacherData?.items ?? [];
  const refresh = useRefresh(SCHOOL_KEYS);
  const refreshGroups = useRefresh(SCHOOL_GROUP_KEYS);
  const { data: groupData } = useCourses({ pageSize: 100 });
  const groups = groupData?.items ?? [];
  const selectedClass = (classes ?? []).find((c) => c.id === classId) ?? null;
  const [linking, setLinking] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);

  const setGroup = async (courseId: string | null) => {
    if (!classId) return;
    setLinking(true);
    setLinkError(null);
    try {
      await schoolApi.setClassGroup(classId, courseId);
      await refreshGroups();
    } catch (err) {
      setLinkError(err instanceof ApiError ? err.message : t.school.week.saveGroupFailed);
    } finally {
      setLinking(false);
    }
  };

  const [modal, setModal] = useState<{ lesson: LessonDto | null; day: Weekday; slotId: string } | null>(null);
  const [form, setForm] = useState({ subjectId: '', teacherId: '', room: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [roomClash, setRoomClash] = useState<RoomConflictDto[]>([]);

  const openEmpty = (day: Weekday, slotId: string) => {
    setModal({ lesson: null, day, slotId });
    setForm({ subjectId: (subjects ?? [])[0]?.subjectId ?? '', teacherId: '', room: '' });
    setError(null);
    setRoomClash([]);
  };

  const openLesson = (lesson: LessonDto) => {
    setModal({ lesson, day: lesson.dayOfWeek, slotId: lesson.timeSlotId });
    setForm({ subjectId: lesson.subjectId, teacherId: lesson.teacherId ?? '', room: lesson.room ?? '' });
    setError(null);
    setRoomClash([]);
  };

  /**
   * Rooms are free text and schools genuinely share them, so a double booking
   * is shown as a warning while typing rather than refused on save. A class or
   * teacher clash is a different matter — the database refuses those.
   */
  useEffect(() => {
    const room = form.room.trim();
    if (!modal || !room || !yearId) {
      setRoomClash([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      schoolApi
        .roomConflicts({
          academicYearId: yearId,
          timeSlotId: modal.slotId,
          dayOfWeek: modal.day,
          room,
          exceptId: modal.lesson?.id,
        })
        .then((rows) => {
          if (!cancelled) setRoomClash(rows);
        })
        .catch(() => setRoomClash([]));
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [form.room, modal, yearId]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!modal) return;
    setSaving(true);
    setError(null);
    try {
      if (modal.lesson) {
        await schoolApi.updateLesson(modal.lesson.id, {
          subjectId: form.subjectId,
          teacherId: form.teacherId || null,
          room: form.room || null,
        });
      } else {
        await schoolApi.createLesson({
          classId,
          subjectId: form.subjectId,
          timeSlotId: modal.slotId,
          dayOfWeek: modal.day,
          teacherId: form.teacherId || undefined,
          room: form.room || null,
        });
      }
      setModal(null);
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.school.schedule.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  const removeLesson = async () => {
    if (!modal?.lesson || !(await ask({ message: t.school.schedule.confirmDelete, action: 'delete' }))) return;
    await schoolApi.removeLesson(modal.lesson.id);
    setModal(null);
    await refresh();
  };

  if (yearsLoading) return <Spinner />;
  if ((years ?? []).length === 0) {
    return (
      <div>
        <PageHeader title={t.school.schedule.title} subtitle={t.school.schedule.subtitle} />
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <EmptyState icon={<CalendarDays size={32} />} title={t.school.common.noYears} description={t.school.common.noYearsBody} />
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title={t.school.schedule.title}
        subtitle={t.school.schedule.subtitle}
        action={
          <Button variant="secondary" onClick={print} data-print-hide>
            <Printer size={16} /> {t.school.schedule.print}
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap gap-3" data-print-hide>
        <select
          value={yearId}
          onChange={(e) => setYearId(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
        >
          {(years ?? []).map((y) => (
            <option key={y.id} value={y.id}>{y.name}</option>
          ))}
        </select>
        <select
          value={classId}
          onChange={(e) => setClassId(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
        >
          {(classes ?? []).length === 0 && <option value="">{t.school.common.selectClass}</option>}
          {(classes ?? []).map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        {selectedClass && (
          <label className="flex items-center gap-2 text-sm text-slate-600">
            {t.school.week.group}
            <select
              value={selectedClass.courseId ?? ''}
              disabled={linking || !(can('schedule.update') || can('classes.update'))}
              onChange={(e) => void setGroup(e.target.value || null)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500 disabled:bg-slate-50 disabled:text-slate-500"
            >
              <option value="">{t.school.week.noGroup}</option>
              {groups.map((group) => (
                <option key={group.id} value={group.id}>{group.name}</option>
              ))}
            </select>
          </label>
        )}
        {linkError && <p className="self-center text-sm text-rose-600">{linkError}</p>}
      </div>

      {(slots ?? []).length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <EmptyState icon={<CalendarDays size={32} />} title={t.school.schedule.noSlots} description={t.school.schedule.noSlotsBody} />
        </div>
      ) : !classId ? (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <EmptyState icon={<CalendarDays size={32} />} title={t.school.classes.empty} description={t.school.classes.emptyBody} />
        </div>
      ) : isLoading ? (
        <Spinner />
      ) : (
        <div className="space-y-4">
          <TimetableGrid
            slots={slots ?? []}
            workingDays={settings?.workingDays ?? []}
            lessons={lessons ?? []}
            onEmptyClick={can('schedule.create') ? openEmpty : () => undefined}
            onLessonClick={openLesson}
          />

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-sm font-semibold text-slate-700">{t.school.schedule.coverage}</h3>
            <div className="mt-3 flex flex-wrap gap-2">
              {(subjects ?? []).map((s) => {
                const diff = s.scheduledCount - s.weeklyHours;
                const tone =
                  diff === 0 ? 'bg-emerald-50 text-emerald-700' : diff < 0 ? 'bg-amber-50 text-amber-700' : 'bg-rose-50 text-rose-700';
                return (
                  <span key={s.assignmentId} className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${tone}`}>
                    {s.subjectName}: {s.scheduledCount}/{s.weeklyHours}
                    {diff < 0 && ` · ${t.school.curriculum.missing(-diff)}`}
                    {diff > 0 && ` · ${t.school.curriculum.extra(diff)}`}
                  </span>
                );
              })}
              {(subjects ?? []).length === 0 && <p className="text-sm text-slate-400">{t.school.classes.subjectsEmptyBody}</p>}
            </div>
          </div>
        </div>
      )}

      <Modal
        open={modal !== null}
        onClose={() => setModal(null)}
        title={modal?.lesson ? t.school.schedule.editLesson : t.school.schedule.addLesson}
        size="sm"
      >
        {modal && (
          <form onSubmit={submit} className="space-y-4">
            <fieldset disabled={modal?.lesson ? !can('schedule.update') : !can('schedule.create')} className="m-0 min-w-0 space-y-4 border-0 p-0">
            <div className="rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-600">
              {weekdayLabel(t, modal.day)} ·{' '}
              {(() => {
                const slot = (slots ?? []).find((s) => s.id === modal.slotId);
                return slot ? `${slot.startTime}–${slot.endTime}` : '';
              })()}
            </div>
            <Select
              label={`${t.school.common.subject} *`}
              required
              value={form.subjectId}
              onChange={(e) => setForm({ ...form, subjectId: e.target.value })}
            >
              <option value="">{t.school.common.selectSubject}</option>
              {(subjects ?? []).map((s) => (
                <option key={s.subjectId} value={s.subjectId}>{s.subjectName}</option>
              ))}
            </Select>
            <Select
              label={t.school.schedule.teacherOverride}
              value={form.teacherId}
              onChange={(e) => setForm({ ...form, teacherId: e.target.value })}
            >
              <option value="">{t.school.schedule.teacherFromCurriculum}</option>
              {teachers.map((teacher) => (
                <option key={teacher.id} value={teacher.id}>{teacher.fullName}</option>
              ))}
            </Select>
            <Input label={t.school.schedule.room} value={form.room} onChange={(e) => setForm({ ...form, room: e.target.value })} />
            {roomClash.length > 0 && (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                {roomClash.map((c) => `${c.className} · ${c.subjectName}`).join(', ')}
              </p>
            )}
            {error && <p className="text-sm text-rose-600">{error}</p>}
            <div className="flex justify-between gap-3 pt-2">
              {modal.lesson && can('schedule.delete') ? (
                <Button type="button" variant="danger" onClick={removeLesson}>
                  <Trash2 size={16} /> {t.common.delete}
                </Button>
              ) : (
                <span />
              )}
              <div className="flex gap-3">
                <Button type="button" variant="secondary" onClick={() => setModal(null)}>{t.common.cancel}</Button>
                <Button type="submit" disabled={saving || !form.subjectId}>
                  {saving ? t.common.saving : t.common.save}
                </Button>
              </div>
            </div>
            </fieldset>
          </form>
        )}
      </Modal>
    </div>
  );
}
