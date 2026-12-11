import { useState, type FormEvent } from 'react';
import { ArrowLeft, BookOpen, CalendarDays, Pencil, Trash2, UserMinus, UserPlus, Users } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import type { ClassMemberDto } from '@edu/contracts';
import { schoolApi } from '@/api/school';
import { ApiError } from '@/api/http';
import { Badge, Button, EmptyState, Input, Modal, Select, Spinner } from '@/components/ui';
import { TimetableGrid } from '@/components/school/TimetableGrid';
import { RemoveFromSchoolModal, TransferModal } from '@/components/school/StudentMovementModals';
import { useI18n } from '@/i18n';
import { formatDate } from '@/lib/format';
import { studentNumber } from '@/lib/school';
import {
  useClassMembers,
  useClassSubjects,
  useLessons,
  useSchoolClass,
  useSchoolClasses,
  useSchoolSettings,
  useTimeSlots,
} from '@/queries/school';
import { useRefresh, useStudents, useTeachers } from '@/queries/hooks';
import { SCHOOL_GROUP_KEYS, SCHOOL_KEYS } from '@/queries/keys';
import { useCan } from '@/lib/permissions';
import { ask, notify } from '@/lib/feedback';
import { phoneCardLabels } from '@/lib/phoneCards';

type Tab = 'students' | 'subjects' | 'schedule';

/** One class: who is in it, what it studies, and when. */
export function SchoolClassDetail() {
  const can = useCan();
  const { t } = useI18n();
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const { data: schoolClass, isLoading } = useSchoolClass(id);
  const { data: members } = useClassMembers(id);
  const { data: subjects } = useClassSubjects(id);
  const { data: slots } = useTimeSlots();
  const { data: settings } = useSchoolSettings();
  const { data: lessons } = useLessons({ classId: id }, Boolean(id));
  const { data: siblings } = useSchoolClasses({ academicYearId: schoolClass?.academicYearId });
  const { data: teacherData } = useTeachers({ pageSize: 200 });
  const { data: studentData } = useStudents({ status: 'active', pageSize: 500 });
  const teachers = teacherData?.items ?? [];
  const refresh = useRefresh(SCHOOL_KEYS);
  const refreshGroups = useRefresh(SCHOOL_GROUP_KEYS);

  const [tab, setTab] = useState<Tab>('students');
  const [addOpen, setAddOpen] = useState(false);
  const [addForm, setAddForm] = useState({ studentIds: [] as string[], startDate: new Date().toISOString().slice(0, 10) });
  const [addError, setAddError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({ section: '', classTeacherId: '' });
  const [transferFor, setTransferFor] = useState<ClassMemberDto | null>(null);
  const [removeFor, setRemoveFor] = useState<ClassMemberDto | null>(null);

  if (isLoading) return <Spinner />;
  if (!schoolClass) {
    return <EmptyState icon={<Users size={32} />} title={t.school.classes.notFound} description={t.school.classes.notFoundBody} />;
  }

  const memberIds = new Set((members ?? []).map((m) => m.studentId));
  const addable = (studentData?.items ?? []).filter((s) => !memberIds.has(s.id));

  const addStudents = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setAddError(null);
    try {
      await schoolApi.addStudents(schoolClass.id, addForm);
      setAddOpen(false);
      setAddForm({ studentIds: [], startDate: addForm.startDate });
      await refresh();
    } catch (err) {
      setAddError(err instanceof ApiError ? err.message : t.school.classes.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  const saveClass = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await schoolApi.updateClass(schoolClass.id, {
        section: editForm.section,
        classTeacherId: editForm.classTeacherId || null,
      });
      setEditOpen(false);
      await refresh();
    } catch (err) {
      notify.error(err instanceof ApiError ? err.message : t.school.classes.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  const removeClass = async () => {
    if (!(await ask({ message: t.school.classes.confirmDelete(schoolClass.name), action: 'delete' }))) return;
    try {
      await schoolApi.removeClass(schoolClass.id);
      await refreshGroups();
      navigate('/school/classes');
    } catch (err) {
      notify.error(err instanceof ApiError ? err.message : t.school.classes.saveFailed);
    }
  };

  const setAssignmentTeacher = async (assignmentId: string, teacherId: string) => {
    try {
      await schoolApi.updateAssignment(assignmentId, teacherId || null);
      await refresh();
    } catch (err) {
      notify.error(err instanceof ApiError ? err.message : t.school.classes.saveFailed);
    }
  };

  const tabs: { key: Tab; label: string; icon: React.ReactNode; count: number }[] = [
    { key: 'students', label: t.school.classes.tabs.students, icon: <Users size={16} />, count: members?.length ?? 0 },
    { key: 'subjects', label: t.school.classes.tabs.subjects, icon: <BookOpen size={16} />, count: subjects?.length ?? 0 },
    { key: 'schedule', label: t.school.classes.tabs.schedule, icon: <CalendarDays size={16} />, count: lessons?.length ?? 0 },
  ];

  return (
    <div>
      <button onClick={() => navigate('/school/classes')} className="mb-4 flex items-center gap-2 text-sm text-slate-500 transition hover:text-slate-900">
        <ArrowLeft size={16} /> {t.school.classes.back}
      </button>

      <div className="mb-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-center gap-4">
            <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-sky-100 text-xl font-bold text-sky-700">
              {schoolClass.name}
            </span>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">{t.school.common.gradeN(schoolClass.gradeLevel)}</h1>
              <p className="mt-1 text-sm text-slate-500">
                {schoolClass.academicYearName} · {t.school.classes.classTeacher}:{' '}
                {schoolClass.classTeacherName ?? t.school.common.noTeacher}
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                setEditForm({ section: schoolClass.section, classTeacherId: schoolClass.classTeacherId ?? '' });
                setEditOpen(true);
              }}
            >
              <Pencil size={16} /> {t.common.edit}
            </Button>
            {can('classes.delete') && (
              <Button variant="secondary" onClick={removeClass}>
                <Trash2 size={16} /> {t.common.delete}
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="mb-4 flex gap-1 border-b border-slate-200">
        {tabs.map((item) => (
          <button
            key={item.key}
            onClick={() => setTab(item.key)}
            className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
              tab === item.key ? 'border-sky-600 text-sky-700' : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            {item.icon}
            {item.label}
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">{item.count}</span>
          </button>
        ))}
      </div>

      {tab === 'students' && (
        <div>
          <div className="mb-3 flex justify-end">
            {can('classes.members') && (
              <Button size="sm" onClick={() => { setAddError(null); setAddOpen(true); }}>
                <UserPlus size={16} /> {t.school.classes.addStudents}
              </Button>
            )}
          </div>
          {(members ?? []).length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
              <EmptyState icon={<Users size={32} />} title={t.school.classes.membersEmpty} description={t.school.classes.membersEmptyBody} />
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full phone-cards" style={phoneCardLabels([t.school.profile.studentId, t.common.name, t.school.classes.joined, t.common.status, t.common.actions])}>
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-6 py-3">{t.school.profile.studentId}</th>
                    <th className="px-6 py-3">{t.common.name}</th>
                    <th className="px-6 py-3">{t.school.classes.joined}</th>
                    <th className="px-6 py-3">{t.common.status}</th>
                    <th className="px-6 py-3 text-right">{t.common.actions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(members ?? []).map((m) => (
                    <tr key={m.historyId} className="transition hover:bg-slate-50/50">
                      <td className="px-6 py-4 text-sm text-slate-500">{studentNumber(m.studentNumber)}</td>
                      <td className="px-6 py-4">
                        <button
                          onClick={() => navigate(`/students/${m.studentId}`)}
                          className="font-medium text-slate-900 hover:text-sky-700"
                        >
                          {m.fullName}
                        </button>
                      </td>
                      <td className="px-6 py-4 text-sm text-slate-500">{formatDate(m.startDate)}</td>
                      <td className="px-6 py-4"><Badge status={m.status} /></td>
                      <td data-phone="actions" className="px-6 py-4">
                        <div className="flex justify-end gap-1">
                          {can('classes.members') && (
                            <Button size="sm" variant="secondary" onClick={() => setTransferFor(m)}>
                              {t.school.transfer.action}
                            </Button>
                          )}
                          <button
                            onClick={() => setRemoveFor(m)}
                            title={t.school.removal.action}
                            className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                          >
                            <UserMinus size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'subjects' && (
        (subjects ?? []).length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <EmptyState icon={<BookOpen size={32} />} title={t.school.classes.subjectsEmpty} description={t.school.classes.subjectsEmptyBody} />
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full phone-cards" style={phoneCardLabels([t.school.common.subject, t.school.common.weeklyHours, t.school.curriculum.scheduled, t.school.common.teacher, t.common.actions])}>
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-6 py-3">{t.school.common.subject}</th>
                  <th className="px-6 py-3">{t.school.common.weeklyHours}</th>
                  <th className="px-6 py-3">{t.school.curriculum.scheduled}</th>
                  <th className="px-6 py-3">{t.school.common.teacher}</th>
                  <th className="px-6 py-3 text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(subjects ?? []).map((s) => (
                  <tr key={s.assignmentId} className="transition hover:bg-slate-50/50">
                    <td data-phone="title" className="px-6 py-4 font-medium text-slate-900">{s.subjectName}</td>
                    <td className="px-6 py-4 text-sm text-slate-600">{s.weeklyHours}</td>
                    <td className="px-6 py-4 text-sm text-slate-600">{s.scheduledCount}</td>
                    <td className="px-6 py-4">
                      <select
                        value={s.teacherId ?? ''}
                        onChange={(e) => setAssignmentTeacher(s.assignmentId, e.target.value)}
                        className="rounded-lg border border-slate-300 px-2 py-1 text-sm text-slate-900"
                      >
                        <option value="">{t.school.common.noTeacher}</option>
                        {teachers.map((teacher) => (
                          <option key={teacher.id} value={teacher.id}>{teacher.fullName}</option>
                        ))}
                      </select>
                    </td>
                    <td data-phone="actions" className="px-6 py-4 text-right">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => navigate(`/school/grades?classId=${schoolClass.id}&subjectId=${s.subjectId}`)}
                      >
                        {t.school.classes.openJournal}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {tab === 'schedule' &&
        ((slots ?? []).length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <EmptyState icon={<CalendarDays size={32} />} title={t.school.schedule.noSlots} description={t.school.schedule.noSlotsBody} />
          </div>
        ) : (
          <TimetableGrid slots={slots ?? []} workingDays={settings?.workingDays ?? []} lessons={lessons ?? []} />
        ))}

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title={t.school.classes.addStudentsTitle(schoolClass.name)} size="md">
        <form onSubmit={addStudents} className="space-y-4">
          <Input
            label={`${t.school.classes.startDate} *`}
            type="date"
            required
            value={addForm.startDate}
            onChange={(e) => setAddForm({ ...addForm, startDate: e.target.value })}
          />
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">{t.school.classes.selectStudents}</label>
            {addable.length === 0 ? (
              <p className="text-sm text-slate-400">{t.school.classes.noAvailable}</p>
            ) : (
              <div className="max-h-64 space-y-1 overflow-y-auto rounded-xl border border-slate-200 p-2">
                {addable.map((s) => {
                  const on = addForm.studentIds.includes(s.id);
                  return (
                    <label key={s.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50">
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() =>
                          setAddForm({
                            ...addForm,
                            studentIds: on ? addForm.studentIds.filter((x) => x !== s.id) : [...addForm.studentIds, s.id],
                          })
                        }
                        className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                      />
                      <span className="text-slate-700">{s.fullName}</span>
                      <span className="ml-auto text-xs text-slate-400">{studentNumber(s.studentNumber)}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
          {addError && <p className="text-sm text-rose-600">{addError}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setAddOpen(false)}>{t.common.cancel}</Button>
            <Button type="submit" disabled={saving || addForm.studentIds.length === 0}>
              {saving ? t.common.saving : t.school.classes.addStudents}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title={t.school.classes.edit} size="sm">
        <form onSubmit={saveClass} className="space-y-4">
          <Input
            label={`${t.school.classes.section} *`}
            required
            value={editForm.section}
            onChange={(e) => setEditForm({ ...editForm, section: e.target.value })}
          />
          <Select
            label={t.school.classes.classTeacher}
            value={editForm.classTeacherId}
            onChange={(e) => setEditForm({ ...editForm, classTeacherId: e.target.value })}
          >
            <option value="">{t.school.common.noTeacher}</option>
            {teachers.map((teacher) => (
              <option key={teacher.id} value={teacher.id}>{teacher.fullName}</option>
            ))}
          </Select>
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setEditOpen(false)}>{t.common.cancel}</Button>
            <Button type="submit" disabled={saving}>{saving ? t.common.saving : t.common.saveChanges}</Button>
          </div>
        </form>
      </Modal>

      {transferFor && (
        <TransferModal
          open
          onClose={() => setTransferFor(null)}
          studentId={transferFor.studentId}
          studentName={transferFor.fullName}
          classes={(siblings ?? []).filter((c) => c.id !== schoolClass.id)}
        />
      )}
      {removeFor && (
        <RemoveFromSchoolModal open onClose={() => setRemoveFor(null)} studentId={removeFor.studentId} studentName={removeFor.fullName} />
      )}
    </div>
  );
}
