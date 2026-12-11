import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, ClipboardList, Lock, Plus, X } from 'lucide-react';
import type { GradeDto } from '@edu/contracts';
import { schoolApi } from '@/api/school';
import { ApiError } from '@/api/http';
import { Button, EmptyState, Input, Modal, PageHeader, Select, Spinner, Textarea } from '@/components/ui';
import { useI18n } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { formatDate } from '@/lib/format';
import { GRADE_VALUES, gradeTone, lessonTypeLabel, periodLabel, studentNumber } from '@/lib/school';
import {
  pickDefaultYear,
  useAcademicYears,
  useClassSubjects,
  useJournal,
  useLessonTypes,
  useSchoolClasses,
  useTeacherHome,
  useYearJournal,
} from '@/queries/school';
import { useRefresh } from '@/queries/hooks';
import { SCHOOL_KEYS } from '@/queries/keys';
import { useCan } from '@/lib/permissions';
import { ask, notify } from '@/lib/feedback';
import { phoneCardLabels } from '@/lib/phoneCards';

const YEAR = 'year';

/**
 * The class journal: marks for a period, the period grade built from them, and
 * the year grade built from those.
 *
 * A teacher sees only their own class × subject pairs; an administrator picks
 * any class. Both are the same screen — the server decides what is allowed.
 */
export function SchoolGrades() {
  const can = useCan();
  const { t } = useI18n();
  const { user } = useAuth();
  const isTeacher = user?.role === 'teacher';
  const [params, setParams] = useSearchParams();
  const refresh = useRefresh(SCHOOL_KEYS);

  const { data: years } = useAcademicYears();
  const [yearId, setYearId] = useState('');
  useEffect(() => {
    if (!yearId) setYearId(pickDefaultYear(years)?.id ?? '');
  }, [years, yearId]);

  const { data: home } = useTeacherHome(isTeacher);
  const { data: lessonTypes } = useLessonTypes();
  const { data: classes } = useSchoolClasses({ academicYearId: isTeacher ? undefined : yearId });

  const classId = params.get('classId') ?? '';
  const subjectId = params.get('subjectId') ?? '';
  const periodId = params.get('periodId') ?? '';
  const setParam = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true });
  };

  const { data: classSubjects } = useClassSubjects(!isTeacher && classId ? classId : undefined);
  const teacherClasses = useMemo(() => {
    const seen = new Map<string, string>();
    for (const a of home?.assignments ?? []) seen.set(a.classId, a.className);
    return [...seen].map(([id, name]) => ({ id, name }));
  }, [home]);
  const subjectOptions = isTeacher
    ? (home?.assignments ?? []).filter((a) => a.classId === classId).map((a) => ({ id: a.subjectId, name: a.subjectName }))
    : (classSubjects ?? []).map((s) => ({ id: s.subjectId, name: s.subjectName }));

  // Which academic year the chosen class belongs to — its periods drive the tabs.
  const chosenYearId = isTeacher
    ? (home?.assignments ?? []).find((a) => a.classId === classId)?.academicYearId ?? ''
    : (classes ?? []).find((c) => c.id === classId)?.academicYearId ?? yearId;
  const periods = (years ?? []).find((y) => y.id === chosenYearId)?.periods ?? [];

  useEffect(() => {
    if (!periodId && periods.length > 0) setParam({ periodId: periods[0].id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periods.length, periodId]);

  const isYearView = periodId === YEAR;
  const { data: journal, isLoading } = useJournal({
    classId,
    subjectId,
    gradingPeriodId: isYearView ? undefined : periodId,
  });
  const { data: yearJournal } = useYearJournal({ classId, subjectId }, isYearView);

  const [gradeModal, setGradeModal] = useState<{ studentId: string; name: string; grade: GradeDto | null } | null>(null);
  const [gradeForm, setGradeForm] = useState({ value: 5, lessonTypeId: '', gradeDate: '', comment: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [finals, setFinals] = useState<Record<string, string>>({});

  const openGrade = (studentId: string, name: string, grade: GradeDto | null) => {
    const period = journal?.period;
    const today = new Date().toISOString().slice(0, 10);
    const within = period && today >= period.startDate && today <= period.endDate ? today : period?.startDate ?? today;
    setGradeForm({
      value: grade?.value ?? 5,
      lessonTypeId: grade?.lessonTypeId ?? '',
      gradeDate: grade?.gradeDate ?? within,
      comment: grade?.comment ?? '',
    });
    setError(null);
    setGradeModal({ studentId, name, grade });
  };

  const submitGrade = async (e: FormEvent) => {
    e.preventDefault();
    if (!gradeModal || !journal) return;
    setSaving(true);
    setError(null);
    try {
      if (gradeModal.grade) {
        await schoolApi.updateGrade(gradeModal.grade.id, {
          value: Number(gradeForm.value),
          lessonTypeId: gradeForm.lessonTypeId || null,
          gradeDate: gradeForm.gradeDate,
          comment: gradeForm.comment || null,
        });
      } else {
        await schoolApi.createGrade({
          studentId: gradeModal.studentId,
          subjectId,
          classId,
          gradingPeriodId: journal.period.id,
          value: Number(gradeForm.value),
          lessonTypeId: gradeForm.lessonTypeId || null,
          gradeDate: gradeForm.gradeDate,
          comment: gradeForm.comment || null,
        });
      }
      setGradeModal(null);
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.school.grades.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  const voidGrade = async () => {
    if (!gradeModal?.grade || !(await ask({ message: t.school.grades.confirmVoid, action: 'delete' }))) return;
    await schoolApi.voidGrade(gradeModal.grade.id);
    setGradeModal(null);
    await refresh();
  };

  const saveFinal = async (studentId: string, value: number, gradingPeriodId: string | null) => {
    try {
      await schoolApi.setFinal({ studentId, subjectId, classId, gradingPeriodId, value });
      await refresh();
    } catch (err) {
      notify.error(err instanceof ApiError ? err.message : t.school.grades.saveFailed);
    }
  };

  const classOptions = isTeacher ? teacherClasses : (classes ?? []).map((c) => ({ id: c.id, name: c.name }));

  return (
    <div>
      <PageHeader title={t.school.grades.title} subtitle={t.school.grades.subtitle} />

      {isTeacher && (home?.assignments ?? []).length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <EmptyState icon={<ClipboardList size={32} />} title={t.school.grades.noAssignments} description={t.school.teacherHome.noAssignmentsBody} />
        </div>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap gap-3">
            {!isTeacher && (
              <select
                value={yearId}
                onChange={(e) => { setYearId(e.target.value); setParam({ classId: '', subjectId: '', periodId: '' }); }}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
              >
                {(years ?? []).map((y) => (
                  <option key={y.id} value={y.id}>{y.name}</option>
                ))}
              </select>
            )}
            <select
              value={classId}
              onChange={(e) => setParam({ classId: e.target.value, subjectId: '' })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
            >
              <option value="">{t.school.common.selectClass}</option>
              {classOptions.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <select
              value={subjectId}
              onChange={(e) => setParam({ subjectId: e.target.value })}
              disabled={!classId}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500 disabled:bg-slate-50"
            >
              <option value="">{t.school.common.selectSubject}</option>
              {subjectOptions.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>

          {classId && subjectId && periods.length > 0 && (
            <div className="mb-4 flex flex-wrap gap-1 border-b border-slate-200">
              {periods.map((p) => (
                <button
                  key={p.id}
                  onClick={() => setParam({ periodId: p.id })}
                  className={`flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
                    periodId === p.id ? 'border-sky-600 text-sky-700' : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {periodLabel(t, p)}
                  {p.locked && <Lock size={12} className="text-slate-400" />}
                </button>
              ))}
              <button
                onClick={() => setParam({ periodId: YEAR })}
                className={`border-b-2 px-4 py-2.5 text-sm font-medium transition ${
                  isYearView ? 'border-sky-600 text-sky-700' : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                {t.school.grades.yearView}
              </button>
            </div>
          )}

          {!classId || !subjectId ? (
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
              <EmptyState icon={<ClipboardList size={32} />} title={t.school.grades.title} description={t.school.grades.chooseBody} />
            </div>
          ) : isYearView ? (
            !yearJournal ? (
              <Spinner />
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <th className="px-6 py-3">{t.common.student}</th>
                      {yearJournal.periods.map((p) => (
                        <th key={p.id} className="px-4 py-3 text-center">{periodLabel(t, p)}</th>
                      ))}
                      <th className="px-4 py-3 text-center">{t.school.grades.suggested}</th>
                      <th className="px-4 py-3 text-center">{t.school.grades.yearFinal}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {yearJournal.rows.map((row) => (
                      <tr key={row.studentId}>
                        <td className="px-6 py-3">
                          <p className="text-sm font-medium text-slate-900">{row.fullName}</p>
                          <p className="text-xs text-slate-400">{studentNumber(row.studentNumber)}</p>
                        </td>
                        {yearJournal.periods.map((p) => (
                          <td key={p.id} className="px-4 py-3 text-center">
                            <span className={`inline-flex h-7 w-7 items-center justify-center rounded-lg text-sm font-semibold ring-1 ring-inset ${gradeTone(row.periodFinals[p.id])}`}>
                              {row.periodFinals[p.id] ?? '—'}
                            </span>
                          </td>
                        ))}
                        <td className="px-4 py-3 text-center text-sm text-slate-500">{row.suggestedFinal ?? '—'}</td>
                        <td className="px-4 py-3">
                          <FinalCell
                            value={row.final?.value ?? null}
                            suggested={row.suggestedFinal}
                            canEdit={yearJournal.canEdit && can('grades.finals')}
                            draft={finals[`y:${row.studentId}`]}
                            onDraft={(v) => setFinals({ ...finals, [`y:${row.studentId}`]: v })}
                            onSave={(v) => saveFinal(row.studentId, v, null)}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : isLoading || !journal ? (
            <Spinner />
          ) : (
            <div className="space-y-4">
              {!journal.canEdit && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                  <Lock size={16} className="mt-0.5" />
                  <div>
                    <p className="font-medium">{t.school.grades.locked}</p>
                    <p>{t.school.grades.lockedBody}</p>
                  </div>
                </div>
              )}
              <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
                {journal.rows.length === 0 ? (
                  <EmptyState icon={<ClipboardList size={32} />} title={t.school.grades.empty} description={t.school.classes.membersEmptyBody} />
                ) : (
                  <table className="w-full phone-cards" style={phoneCardLabels([t.common.student, t.school.grades.title, t.school.grades.suggested, t.school.grades.periodFinal])}>
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                        <th className="px-6 py-3">{t.common.student}</th>
                        <th className="px-6 py-3">{t.school.grades.title}</th>
                        <th className="px-4 py-3 text-center">{t.school.grades.suggested}</th>
                        <th className="px-4 py-3 text-center">{t.school.grades.periodFinal}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {journal.rows.map((row) => (
                        <tr key={row.studentId}>
                          <td data-phone="title" className="px-6 py-3">
                            <p className="text-sm font-medium text-slate-900">{row.fullName}</p>
                            <p className="text-xs text-slate-400">{studentNumber(row.studentNumber)}</p>
                          </td>
                          <td className="px-6 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {row.grades.map((g) => (
                                <button
                                  key={g.id}
                                  onClick={() => journal.canEdit && can('grades.update', 'grades.delete') && openGrade(row.studentId, row.fullName, g)}
                                  title={`${lessonTypeLabel(t, g) || t.school.grades.lessonType} · ${formatDate(g.gradeDate)}${g.comment ? ` · ${g.comment}` : ''}`}
                                  className={`inline-flex h-7 w-7 items-center justify-center rounded-lg text-sm font-semibold ring-1 ring-inset ${gradeTone(g.value)} ${
                                    journal.canEdit ? 'hover:ring-2' : 'cursor-default'
                                  }`}
                                >
                                  {g.value}
                                </button>
                              ))}
                              {journal.canEdit && can('grades.create') && (
                                <button
                                  onClick={() => openGrade(row.studentId, row.fullName, null)}
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-dashed border-slate-300 text-slate-400 transition hover:border-sky-400 hover:text-sky-600"
                                  title={t.school.grades.addGrade}
                                >
                                  <Plus size={14} />
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-center text-sm text-slate-500">{row.suggestedFinal ?? '—'}</td>
                          <td className="px-4 py-3">
                            <FinalCell
                              value={row.final?.value ?? null}
                              suggested={row.suggestedFinal}
                              canEdit={journal.canEdit && can('grades.finals')}
                              draft={finals[`p:${row.studentId}`]}
                              onDraft={(v) => setFinals({ ...finals, [`p:${row.studentId}`]: v })}
                              onSave={(v) => saveFinal(row.studentId, v, journal.period.id)}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}
        </>
      )}

      <Modal
        open={gradeModal !== null}
        onClose={() => setGradeModal(null)}
        title={gradeModal?.grade ? t.school.grades.editGrade : t.school.grades.addGrade}
        size="sm"
      >
        {gradeModal && (
          <form onSubmit={submitGrade} className="space-y-4">
            <fieldset disabled={gradeModal?.grade ? !can('grades.update') : !can('grades.create')} className="m-0 min-w-0 space-y-4 border-0 p-0">
            <p className="text-sm font-medium text-slate-700">{gradeModal.name}</p>
            <div className="grid grid-cols-2 gap-4">
              <Select label={`${t.school.grades.value} *`} value={gradeForm.value} onChange={(e) => setGradeForm({ ...gradeForm, value: Number(e.target.value) })}>
                {GRADE_VALUES.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </Select>
              <Select
                label={t.school.grades.lessonType}
                value={gradeForm.lessonTypeId}
                onChange={(e) => setGradeForm({ ...gradeForm, lessonTypeId: e.target.value })}
              >
                {/* Empty means "whatever the curriculum plans for this subject". */}
                <option value="">—</option>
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
            </div>
            <Input
              label={`${t.school.grades.date} *`}
              type="date"
              required
              value={gradeForm.gradeDate}
              onChange={(e) => setGradeForm({ ...gradeForm, gradeDate: e.target.value })}
            />
            <Textarea label={t.school.grades.comment} rows={2} value={gradeForm.comment} onChange={(e) => setGradeForm({ ...gradeForm, comment: e.target.value })} />
            {error && <p className="text-sm text-rose-600">{error}</p>}
            <div className="flex justify-between gap-3 pt-2">
              {gradeModal.grade && can('grades.delete') ? (
                <Button type="button" variant="danger" onClick={voidGrade}>
                  <X size={16} /> {t.common.delete}
                </Button>
              ) : (
                <span />
              )}
              <div className="flex gap-3">
                <Button type="button" variant="secondary" onClick={() => setGradeModal(null)}>{t.common.cancel}</Button>
                <Button type="submit" disabled={saving}>{saving ? t.common.saving : t.common.save}</Button>
              </div>
            </div>
            </fieldset>
          </form>
        )}
      </Modal>
    </div>
  );
}

/** The confirmed grade, with the suggestion one click away. */
function FinalCell({
  value,
  suggested,
  canEdit,
  draft,
  onDraft,
  onSave,
}: {
  value: number | null;
  suggested: number | null;
  canEdit: boolean;
  draft: string | undefined;
  onDraft: (v: string) => void;
  onSave: (value: number) => void;
}) {
  const { t } = useI18n();
  const current = draft ?? (value !== null ? String(value) : '');

  if (!canEdit) {
    return (
      <div className="text-center">
        <span className={`inline-flex h-8 w-8 items-center justify-center rounded-lg text-sm font-bold ring-1 ring-inset ${gradeTone(value)}`}>
          {value ?? '—'}
        </span>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-center gap-1.5">
      <select
        value={current}
        onChange={(e) => onDraft(e.target.value)}
        className="rounded-lg border border-slate-300 px-2 py-1 text-sm text-slate-900"
      >
        <option value="">—</option>
        {GRADE_VALUES.map((v) => (
          <option key={v} value={v}>{v}</option>
        ))}
      </select>
      {current && Number(current) !== value && (
        <button
          onClick={() => onSave(Number(current))}
          title={t.school.grades.confirm}
          className="rounded-lg p-1.5 text-emerald-600 transition hover:bg-emerald-50"
        >
          <CheckCircle2 size={18} />
        </button>
      )}
      {!current && suggested !== null && (
        <button
          onClick={() => onSave(suggested)}
          title={t.school.grades.suggestedHint}
          className="rounded-lg px-2 py-1 text-xs font-medium text-sky-600 transition hover:bg-sky-50"
        >
          {suggested}
        </button>
      )}
    </div>
  );
}
