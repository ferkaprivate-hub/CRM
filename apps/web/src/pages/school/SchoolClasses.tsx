import { useEffect, useState, type FormEvent } from 'react';
import { GraduationCap, Plus, Search, Users } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { SchoolClassDto } from '@edu/contracts';
import { schoolApi } from '@/api/school';
import { ApiError } from '@/api/http';
import { Button, EmptyState, Input, Modal, PageHeader, Select, Spinner } from '@/components/ui';
import { useI18n } from '@/i18n';
import { pickDefaultYear, useAcademicYears, useSchoolClasses } from '@/queries/school';
import { useDebouncedValue, useRefresh, useTeachers } from '@/queries/hooks';
import { SCHOOL_KEYS } from '@/queries/keys';
import { useCan } from '@/lib/permissions';

const GRADES = Array.from({ length: 12 }, (_, i) => i + 1);

/** The school's classes for one academic year. */
export function SchoolClasses() {
  const can = useCan();
  const { t } = useI18n();
  const navigate = useNavigate();
  const { data: years, isLoading: yearsLoading } = useAcademicYears();
  const [yearId, setYearId] = useState('');
  const [grade, setGrade] = useState<number | ''>('');
  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search, 300);
  useEffect(() => {
    if (!yearId) setYearId(pickDefaultYear(years)?.id ?? '');
  }, [years, yearId]);

  const { data: classes, isLoading } = useSchoolClasses({
    academicYearId: yearId,
    gradeLevel: grade || undefined,
    search: debounced || undefined,
  });
  const { data: teacherData } = useTeachers({ pageSize: 200 });
  const teachers = teacherData?.items ?? [];
  const refresh = useRefresh(SCHOOL_KEYS);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ gradeLevel: 1, section: '', classTeacherId: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const created = await schoolApi.createClass({
        academicYearId: yearId,
        gradeLevel: Number(form.gradeLevel),
        section: form.section,
        classTeacherId: form.classTeacherId || null,
      });
      setModalOpen(false);
      await refresh();
      navigate(`/school/classes/${created.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.school.classes.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  if (yearsLoading) return <Spinner />;
  if ((years ?? []).length === 0) {
    return (
      <div>
        <PageHeader title={t.school.classes.title} subtitle={t.school.classes.subtitle} />
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <EmptyState icon={<GraduationCap size={32} />} title={t.school.common.noYears} description={t.school.common.noYearsBody} />
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title={t.school.classes.title}
        subtitle={t.school.classes.subtitle}
        action={can('classes.create') && 
          <Button onClick={() => { setForm({ gradeLevel: grade || 1, section: '', classTeacherId: '' }); setError(null); setModalOpen(true); }}>
            <Plus size={18} /> {t.school.classes.add}
          </Button>
        }
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row">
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
        <div className="relative flex-1">
          <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.school.classes.searchPlaceholder}
            className="w-full rounded-lg border border-slate-300 py-2 pl-10 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
          />
        </div>
      </div>

      {isLoading ? (
        <Spinner />
      ) : (classes ?? []).length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <EmptyState icon={<GraduationCap size={32} />} title={t.school.classes.empty} description={t.school.classes.emptyBody} />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {(classes ?? []).map((c: SchoolClassDto) => (
            <button
              key={c.id}
              onClick={() => navigate(`/school/classes/${c.id}`)}
              className="rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:border-sky-200 hover:shadow-md"
            >
              <div className="flex items-center justify-between">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-50 text-lg font-bold text-sky-700">
                  {c.name}
                </span>
                <span className="inline-flex items-center gap-1.5 text-sm text-slate-500">
                  <Users size={15} className="text-slate-400" />
                  {c.studentCount}
                </span>
              </div>
              <p className="mt-4 text-sm font-medium text-slate-900">{t.school.common.gradeN(c.gradeLevel)}</p>
              <p className="mt-0.5 truncate text-sm text-slate-500">
                {c.classTeacherName ?? t.school.common.noTeacher}
              </p>
            </button>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={t.school.classes.add} size="sm">
        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Select
              label={`${t.school.classes.gradeLevel} *`}
              value={form.gradeLevel}
              onChange={(e) => setForm({ ...form, gradeLevel: Number(e.target.value) })}
            >
              {GRADES.map((g) => (
                <option key={g} value={g}>{t.school.common.gradeN(g)}</option>
              ))}
            </Select>
            <Input
              label={`${t.school.classes.section} *`}
              required
              maxLength={10}
              placeholder={t.school.classes.sectionPlaceholder}
              value={form.section}
              onChange={(e) => setForm({ ...form, section: e.target.value })}
            />
          </div>
          <Select
            label={t.school.classes.classTeacher}
            value={form.classTeacherId}
            onChange={(e) => setForm({ ...form, classTeacherId: e.target.value })}
          >
            <option value="">{t.school.common.noTeacher}</option>
            {teachers.map((teacher) => (
              <option key={teacher.id} value={teacher.id}>{teacher.fullName}</option>
            ))}
          </Select>
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>{t.common.cancel}</Button>
            <Button type="submit" disabled={saving || !form.section.trim()}>
              {saving ? t.common.saving : t.school.classes.add}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
