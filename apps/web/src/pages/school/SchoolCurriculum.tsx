import { useEffect, useState, type FormEvent } from 'react';
import { Archive, BookMarked, Copy, Pencil, Plus, RotateCcw } from 'lucide-react';
import type { CurriculumItemDto } from '@edu/contracts';
import { schoolApi } from '@/api/school';
import { ApiError } from '@/api/http';
import { Button, EmptyState, Input, Modal, PageHeader, Select, Spinner } from '@/components/ui';
import { useI18n } from '@/i18n';
import {
  pickDefaultYear,
  useAcademicYears,
  useCurriculum,
  useLessonTypes,
  useSchoolClasses,
  useSchoolSubjects,
} from '@/queries/school';
import { useRefresh, useTeachers } from '@/queries/hooks';
import { SCHOOL_KEYS } from '@/queries/keys';
import { lessonTypeLabel } from '@/lib/school';
import { useCan } from '@/lib/permissions';
import { ask, notify } from '@/lib/feedback';
import { phoneCardLabels } from '@/lib/phoneCards';

const GRADES = Array.from({ length: 12 }, (_, i) => i + 1);

/** Scheduled vs required, as a coloured chip: complete, missing N, N over. */
function Coverage({ scheduled, required }: { scheduled: number; required: number }) {
  const { t } = useI18n();
  const diff = scheduled - required;
  const tone =
    diff === 0 ? 'bg-emerald-50 text-emerald-700' : diff < 0 ? 'bg-amber-50 text-amber-700' : 'bg-rose-50 text-rose-700';
  const label = diff === 0 ? t.school.curriculum.complete : diff < 0 ? t.school.curriculum.missing(-diff) : t.school.curriculum.extra(diff);
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${tone}`}>
      {scheduled}/{required} · {label}
    </span>
  );
}

/**
 * The curriculum: what each grade studies, for how many lessons a week, in
 * which classes and with which teacher. The timetable and the grade journal
 * are both checked against it.
 */
export function SchoolCurriculum() {
  const can = useCan();
  const { t } = useI18n();
  const { data: years, isLoading: yearsLoading } = useAcademicYears();
  const [yearId, setYearId] = useState('');
  const [grade, setGrade] = useState<number | ''>('');
  useEffect(() => {
    if (!yearId) setYearId(pickDefaultYear(years)?.id ?? '');
  }, [years, yearId]);

  const { data: items, isLoading } = useCurriculum({ academicYearId: yearId, gradeLevel: grade || undefined });
  const { data: lessonTypes } = useLessonTypes();
  const { data: classes } = useSchoolClasses({ academicYearId: yearId });
  const { data: subjects } = useSchoolSubjects();
  const { data: teacherData } = useTeachers({ pageSize: 200 });
  const teachers = teacherData?.items ?? [];
  const refresh = useRefresh(SCHOOL_KEYS);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CurriculumItemDto | null>(null);
  const [form, setForm] = useState({
    gradeLevel: 1,
    subjectId: '',
    subjectName: '',
    weeklyHours: 1,
    lessonTypeId: '',
    classIds: [] as string[],
    teacherId: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [copyOpen, setCopyOpen] = useState(false);
  const [copyForm, setCopyForm] = useState({ fromAcademicYearId: '', includeAssignments: true });
  const [copyError, setCopyError] = useState<string | null>(null);
  const [copying, setCopying] = useState(false);

  const openAdd = () => {
    setEditing(null);
    setForm({
      gradeLevel: grade || 1,
      subjectId: '',
      subjectName: '',
      weeklyHours: 1,
      lessonTypeId: '',
      classIds: [],
      teacherId: '',
    });
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (item: CurriculumItemDto) => {
    setEditing(item);
    setForm({
      gradeLevel: item.gradeLevel,
      subjectId: item.subjectId,
      subjectName: '',
      weeklyHours: item.weeklyHours,
      lessonTypeId: item.lessonTypeId ?? '',
      classIds: item.assignments.map((a) => a.classId),
      teacherId: item.assignments.find((a) => a.teacherId)?.teacherId ?? '',
    });
    setError(null);
    setModalOpen(true);
  };

  const gradeClasses = (classes ?? []).filter((c) => c.gradeLevel === form.gradeLevel);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (editing) {
        await schoolApi.updateCurriculum(editing.id, {
          weeklyHours: Number(form.weeklyHours),
          lessonTypeId: form.lessonTypeId || null,
          classIds: form.classIds,
          teacherId: form.teacherId || null,
        });
      } else {
        await schoolApi.createCurriculum({
          academicYearId: yearId,
          gradeLevel: Number(form.gradeLevel),
          subjectId: form.subjectId || undefined,
          subjectName: form.subjectId ? undefined : form.subjectName,
          weeklyHours: Number(form.weeklyHours),
          lessonTypeId: form.lessonTypeId || null,
          classIds: form.classIds,
          teacherId: form.teacherId || null,
        });
      }
      setModalOpen(false);
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.school.curriculum.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  const toggleArchived = async (item: CurriculumItemDto) => {
    if (!item.archived && !(await ask({ message: t.school.curriculum.confirmArchive(item.subjectName), action: 'confirm' }))) return;
    await schoolApi.updateCurriculum(item.id, { archived: !item.archived });
    await refresh();
  };

  const copy = async (e: FormEvent) => {
    e.preventDefault();
    setCopying(true);
    setCopyError(null);
    try {
      const result = await schoolApi.copyCurriculum({
        fromAcademicYearId: copyForm.fromAcademicYearId,
        toAcademicYearId: yearId,
        includeAssignments: copyForm.includeAssignments,
      });
      setCopyOpen(false);
      await refresh();
      notify.success(t.school.curriculum.copyResult(result.created, result.skipped));
    } catch (err) {
      setCopyError(err instanceof ApiError ? err.message : t.school.curriculum.copyFailed);
    } finally {
      setCopying(false);
    }
  };

  if (yearsLoading) return <Spinner />;
  if ((years ?? []).length === 0) {
    return (
      <div>
        <PageHeader title={t.school.curriculum.title} subtitle={t.school.curriculum.subtitle} />
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <EmptyState icon={<BookMarked size={32} />} title={t.school.common.noYears} description={t.school.common.noYearsBody} />
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title={t.school.curriculum.title}
        subtitle={t.school.curriculum.subtitle}
        action={can('curriculum.create') && 
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => { setCopyForm({ fromAcademicYearId: '', includeAssignments: true }); setCopyError(null); setCopyOpen(true); }}>
              <Copy size={16} /> {t.school.curriculum.copy}
            </Button>
            <Button onClick={openAdd}>
              <Plus size={18} /> {t.school.curriculum.add}
            </Button>
          </div>
        }
      />

      <div className="mb-4 flex flex-wrap gap-3">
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
          value={grade}
          onChange={(e) => setGrade(e.target.value ? Number(e.target.value) : '')}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
        >
          <option value="">{t.school.common.allGrades}</option>
          {GRADES.map((g) => (
            <option key={g} value={g}>{t.school.common.gradeN(g)}</option>
          ))}
        </select>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {isLoading ? (
          <Spinner />
        ) : (items ?? []).length === 0 ? (
          <EmptyState icon={<BookMarked size={32} />} title={t.school.curriculum.empty} description={t.school.curriculum.emptyBody} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full phone-cards" style={phoneCardLabels([t.school.common.grade, t.school.common.subject, t.school.common.weeklyHours, t.school.session.lessonType, t.school.common.teacher, t.school.common.classes, t.common.actions])}>
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-6 py-3">{t.school.common.grade}</th>
                  <th className="px-6 py-3">{t.school.common.subject}</th>
                  <th className="px-6 py-3">{t.school.common.weeklyHours}</th>
                  <th className="px-6 py-3">{t.school.session.lessonType}</th>
                  <th className="px-6 py-3">{t.school.common.teacher}</th>
                  <th className="px-6 py-3">{t.school.common.classes}</th>
                  <th className="px-6 py-3 text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(items ?? []).map((item) => (
                  <tr key={item.id} className={`transition hover:bg-slate-50/50 ${item.archived ? 'opacity-60' : ''}`}>
                    <td className="px-6 py-4 text-sm text-slate-600">{t.school.common.gradeN(item.gradeLevel)}</td>
                    <td className="px-6 py-4 font-medium text-slate-900">{item.subjectName}</td>
                    <td className="px-6 py-4 text-sm text-slate-600">{item.weeklyHours}</td>
                    <td className="px-6 py-4 text-sm text-slate-600">
                      {lessonTypeLabel(t, item) || <span className="text-slate-400">—</span>}
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-600">
                      {[...new Set(item.assignments.map((a) => a.teacherName).filter(Boolean))].join(', ') || (
                        <span className="text-slate-400">{t.school.common.noTeacher}</span>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      {item.assignments.length === 0 ? (
                        <span className="text-sm text-slate-400">—</span>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {item.assignments.map((a) => (
                            <span key={a.assignmentId} className="inline-flex items-center gap-1.5 rounded-md bg-slate-50 px-2 py-0.5 text-xs">
                              <span className="font-medium text-slate-700">{a.className}</span>
                              <Coverage scheduled={a.scheduledCount} required={item.weeklyHours} />
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td data-phone="actions" className="px-6 py-4">
                      <div className="flex justify-end gap-1">
                        {can('curriculum.update') && (
                          <button onClick={() => openEdit(item)} title={t.common.edit} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600">
                            <Pencil size={16} />
                          </button>
                        )}
                        <button
                          onClick={() => toggleArchived(item)}
                          title={item.archived ? t.school.curriculum.unarchive : t.school.curriculum.archive}
                          className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-amber-600"
                        >
                          {item.archived ? <RotateCcw size={16} /> : <Archive size={16} />}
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

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? t.school.curriculum.edit : t.school.curriculum.add} size="md">
        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Select
              label={`${t.school.common.grade} *`}
              value={form.gradeLevel}
              disabled={Boolean(editing)}
              onChange={(e) => setForm({ ...form, gradeLevel: Number(e.target.value), classIds: [] })}
            >
              {GRADES.map((g) => (
                <option key={g} value={g}>{t.school.common.gradeN(g)}</option>
              ))}
            </Select>
            <Input
              label={`${t.school.common.weeklyHours} *`}
              type="number"
              min={1}
              max={40}
              required
              value={form.weeklyHours}
              onChange={(e) => setForm({ ...form, weeklyHours: Number(e.target.value) })}
            />
          </div>

          {editing ? (
            <Input label={t.school.curriculum.subjectField} value={editing.subjectName} disabled />
          ) : (
            <div className="space-y-2">
              <Select
                label={t.school.curriculum.existingSubject}
                value={form.subjectId}
                onChange={(e) => setForm({ ...form, subjectId: e.target.value })}
              >
                <option value="">{t.school.curriculum.newSubject}</option>
                {(subjects ?? []).map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </Select>
              {!form.subjectId && (
                <Input
                  label={`${t.school.curriculum.newSubject} *`}
                  required
                  value={form.subjectName}
                  placeholder={t.school.curriculum.subjectPlaceholder}
                  onChange={(e) => setForm({ ...form, subjectName: e.target.value })}
                />
              )}
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">{t.school.curriculum.classesField}</label>
            {gradeClasses.length === 0 ? (
              <p className="text-sm text-slate-400">{t.school.curriculum.noClasses}</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {gradeClasses.map((c) => {
                  const on = form.classIds.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() =>
                        setForm({
                          ...form,
                          classIds: on ? form.classIds.filter((id) => id !== c.id) : [...form.classIds, c.id],
                        })
                      }
                      className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition ${
                        on ? 'border-sky-300 bg-sky-50 text-sky-700' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      {c.name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <Select
            label={t.school.session.lessonType}
            value={form.lessonTypeId}
            onChange={(e) => setForm({ ...form, lessonTypeId: e.target.value })}
          >
            {(lessonTypes ?? []).map((type) => (
              <option key={type.id} value={type.id}>
                {lessonTypeLabel(t, {
                  lessonTypeId: type.id,
                  lessonTypeCode: type.code,
                  lessonTypeName: type.name,
                })}
              </option>
            ))}
          </Select>

          <div>
            <Select label={t.school.common.teacher} value={form.teacherId} onChange={(e) => setForm({ ...form, teacherId: e.target.value })}>
              <option value="">{t.school.common.noTeacher}</option>
              {teachers.map((teacher) => (
                <option key={teacher.id} value={teacher.id}>{teacher.fullName}</option>
              ))}
            </Select>
            <p className="mt-1 text-xs text-slate-400">{t.school.curriculum.teacherHint}</p>
          </div>

          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>{t.common.cancel}</Button>
            <Button type="submit" disabled={saving}>{saving ? t.common.saving : editing ? t.common.saveChanges : t.school.curriculum.add}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={copyOpen} onClose={() => setCopyOpen(false)} title={t.school.curriculum.copyTitle} size="sm">
        <form onSubmit={copy} className="space-y-4">
          <p className="text-sm text-slate-500">{t.school.curriculum.copyBody}</p>
          <Select
            label={`${t.school.curriculum.copyFrom} *`}
            required
            value={copyForm.fromAcademicYearId}
            onChange={(e) => setCopyForm({ ...copyForm, fromAcademicYearId: e.target.value })}
          >
            <option value="">—</option>
            {(years ?? []).filter((y) => y.id !== yearId).map((y) => (
              <option key={y.id} value={y.id}>{y.name}</option>
            ))}
          </Select>
          <Input label={t.school.curriculum.copyTo} value={(years ?? []).find((y) => y.id === yearId)?.name ?? ''} disabled />
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
            <input
              type="checkbox"
              checked={copyForm.includeAssignments}
              onChange={(e) => setCopyForm({ ...copyForm, includeAssignments: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
            />
            {t.school.curriculum.includeAssignments}
          </label>
          {copyError && <p className="text-sm text-rose-600">{copyError}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCopyOpen(false)}>{t.common.cancel}</Button>
            <Button type="submit" disabled={copying || !copyForm.fromAcademicYearId}>
              {copying ? t.common.saving : t.school.curriculum.copy}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
