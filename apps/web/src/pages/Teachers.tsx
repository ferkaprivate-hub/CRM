import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { currentDate } from '@edu/core';
import { teachersApi } from '@/api/resources';
import { useAllCourses, useAllTeachers, useRefresh, useSettings } from '@/queries/hooks';
import { qk } from '@/queries/keys';
import { useSalaryTariffs } from '@/queries/salaries';
import { TariffPicker } from '@/components/salaries/SalaryParts';
import { TeacherDetail } from '@/pages/TeacherDetail';
import { useAuth } from '@/lib/auth';
import { ApiError } from '@/api/http';
import { PageHeader, Button, Modal, Input, Select, Textarea, Badge, EmptyState, Spinner } from '@/components/ui';
import { UserPlus, Search, Pencil, Trash2, GraduationCap, X } from 'lucide-react';
import type { Teacher, TeacherInsert, TeacherStatus } from '@/types/database';
import { useI18n } from '@/i18n';
import { schoolApi } from '@/api/school';
import type { TeacherAccountResultDto } from '@edu/contracts';
import { useCan } from '@/lib/permissions';
import { CredentialsModal, type Credentials } from '@/components/CredentialsModal';
import { ask, notify } from '@/lib/feedback';
import { phoneCardLabels } from '@/lib/phoneCards';

/**
 * A teacher's name is flattened onto every group row, so both families move;
 * a start or leave date, or a tariff given on add, moves their salary months.
 */
const TEACHER_KEYS = [qk.teachers.all, qk.courses.all, qk.salaries.all, qk.salaryTariffs.all];

const emptyForm: TeacherInsert = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  subjects: [],
  status: 'active',
  notes: '',
};

export function Teachers() {
  const can = useCan();
  const { t } = useI18n();
  const { organization } = useAuth();
  // Work dates and salaries are a course centre's; a school's form stays as it was.
  const isCentre = organization?.type === 'course_center';
  const canSetTariff = isCentre && can('salaries.tariffs');
  const navigate = useNavigate();
  const { id: detailId } = useParams<{ id: string }>();
  const today = currentDate('Asia/Tashkent');
  const [credentials, setCredentials] = useState<Credentials | null>(null);
  const [busyAccount, setBusyAccount] = useState<string | null>(null);

  const runAccountAction = async (teacherId: string, action: () => Promise<TeacherAccountResultDto | unknown>) => {
    setBusyAccount(teacherId);
    try {
      const result = await action();
      if (result && typeof result === 'object' && 'tempPassword' in result) {
        const r = result as TeacherAccountResultDto;
        const teacher = teachers.find((x) => x.id === teacherId);
        setCredentials({
          name: teacher ? `${teacher.firstName} ${teacher.lastName}`.trim() : r.phone,
          phone: r.phone,
          password: r.tempPassword,
        });
      }
      await refresh();
    } catch (err) {
      notify.error(err instanceof ApiError ? err.message : t.school.teacherAccount.failed);
    } finally {
      setBusyAccount(null);
    }
  };
  const [search, setSearch] = useState('');
  const { data: teachers = [], isLoading: loading } = useAllTeachers();
  const { data: courses = [] } = useAllCourses();
  const { data: settings } = useSettings();
  // Group rows carry a flattened `teacherName`, so renaming a teacher changes
  // what the groups list shows too.
  const refresh = useRefresh(TEACHER_KEYS);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Teacher | null>(null);
  const [form, setForm] = useState<TeacherInsert>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Not columns of the teacher: the work period the form opens, ends or corrects,
  // and the tariff a new teacher starts on.
  const [startedOn, setStartedOn] = useState('');
  const [leftOn, setLeftOn] = useState('');
  const [tariffId, setTariffId] = useState<string | null>(null);
  const { data: tariffs = [] } = useSalaryTariffs(modalOpen && !editing && canSetTariff);





  const openAdd = () => {
    setEditing(null);
    setForm(emptyForm);
    setStartedOn(today);
    setLeftOn('');
    setTariffId(null);
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (teacher: Teacher) => {
    setEditing(teacher);
    setForm({
      firstName: teacher.firstName,
      lastName: teacher.lastName,
      email: teacher.email ?? '',
      phone: teacher.phone ?? '',
      subjects: teacher.subjects ?? [],
      status: teacher.status,
      notes: teacher.notes ?? '',
    });
    setStartedOn(teacher.startedOn ?? '');
    setLeftOn(teacher.leftOn ?? '');
    setTariffId(null);
    setError(null);
    setModalOpen(true);
  };

  /**
   * Which date the edit window asks for. Leaving asks for the last working day,
   * coming back for a new start; otherwise the current period's date can be corrected.
   */
  const dateField = (): 'start' | 'return' | 'leave' | null => {
    if (!isCentre) return null;
    if (!editing) return 'start';
    if (form.status === 'inactive') return 'leave';
    return editing.status === 'inactive' ? 'return' : 'start';
  };
  const changeStatus = (status: TeacherStatus) => {
    setForm({ ...form, status });
    if (!editing) return;
    if (status === 'inactive') setLeftOn(editing.status === 'inactive' ? (editing.leftOn ?? today) : today);
    else setStartedOn(editing.status === 'inactive' ? today : (editing.startedOn ?? today));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);

    const field = dateField();
    const dates: { startedOn?: string; leftOn?: string } = {};
    if ((field === 'start' || field === 'return') && startedOn && (!editing || startedOn !== editing.startedOn || editing.status !== form.status)) {
      dates.startedOn = startedOn;
    }
    if (field === 'leave' && leftOn && (!editing || leftOn !== editing.leftOn || editing.status !== form.status)) dates.leftOn = leftOn;
    const payload = {
      ...form,
      email: form.email || null,
      phone: form.phone || null,
      subjects: form.subjects,
      notes: form.notes || null,
      ...dates,
      // Only a new teacher is put on a tariff here; their page changes it later.
      ...(!editing && canSetTariff && tariffId ? { salaryTariffId: tariffId } : {}),
    };

    try {
      // No organizationId in the body — it comes from the caller's token — and
      // no logAction call: the server writes the audit row inside the same
      // transaction as the change it describes.
      if (editing) {
        await teachersApi.update(editing.id, payload);
      } else {
        await teachersApi.create(payload);
      }
      setModalOpen(false);
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.teachers.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (teacher: Teacher) => {
    if (!(await ask({ message: t.teachers.confirmDelete, action: 'delete' }))) return;
    await teachersApi.remove(teacher.id);
    await refresh();
  };

  const getTeacherGroups = (teacherId: string) =>
    courses.filter((c) => c.teacherIds.includes(teacherId));

  const modal = (
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? t.teachers.editTitle : t.teachers.add} size="lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input label={`${t.common.firstName} *`} required value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
            <Input label={`${t.common.lastName} *`} required value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
            <Input label={t.common.email} type="email" value={form.email ?? ''} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <Input label={t.common.phone} value={form.phone ?? ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            <Select label={t.common.status} value={form.status} onChange={(e) => changeStatus(e.target.value as TeacherStatus)}>
              <option value="active">{t.status.active}</option>
              <option value="inactive">{t.status.inactive}</option>
            </Select>
            {(dateField() === 'start' || dateField() === 'return') && (
              <Input
                label={`${dateField() === 'return' ? t.teachers.returnOn : t.teachers.startedOn} *`}
                type="date"
                required
                value={startedOn}
                onChange={(e) => setStartedOn(e.target.value)}
              />
            )}
            {dateField() === 'leave' && (
              <Input label={`${t.teachers.leftOn} *`} type="date" required max={today} value={leftOn} onChange={(e) => setLeftOn(e.target.value)} />
            )}
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">{t.common.subjects}</label>
            <p className="mb-2 text-xs text-slate-500">{t.teachers.subjectsHint}</p>
            <div className="flex flex-wrap gap-2">
              {(settings?.subjects ?? []).map((s) => {
                const selected = (form.subjects ?? []).includes(s);
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setForm({ ...form, subjects: selected ? (form.subjects ?? []).filter((x) => x !== s) : [...(form.subjects ?? []), s] })}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition ${selected ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}`}
                  >
                    {s}
                    {selected && <X size={12} />}
                  </button>
                );
              })}
              {(settings?.subjects ?? []).length === 0 && (
                <p className="text-sm text-slate-400">{t.common.noSubjectsConfigured}</p>
              )}
            </div>
          </div>
          {!editing && canSetTariff && (
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">{t.teachers.salary}</label>
              <p className="mb-2 text-xs text-slate-500">{t.teachers.salaryHint}</p>
              <TariffPicker tariffs={tariffs} tariffId={tariffId} onChange={setTariffId} />
            </div>
          )}
          <Textarea label={t.common.notes} rows={3} value={form.notes ?? ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>{t.common.cancel}</Button>
            <Button type="submit" disabled={saving}>{saving ? t.common.saving : editing ? t.common.saveChanges : t.teachers.add}</Button>
          </div>
        </form>
      </Modal>
  );

  if (detailId) {
    return (
      <>
        <TeacherDetail teacherId={detailId} onBack={() => navigate('/teachers')} onEdit={openEdit} />
        {modal}
      </>
    );
  }

  const filtered = teachers.filter((teacher) => {
    const matchesSearch =
      !search ||
      `${teacher.firstName} ${teacher.lastName}`.toLowerCase().includes(search.toLowerCase()) ||
      teacher.email?.toLowerCase().includes(search.toLowerCase()) ||
      teacher.phone?.toLowerCase().includes(search.toLowerCase()) ||
      teacher.subjects.some((s) => s.toLowerCase().includes(search.toLowerCase()));
    const matchesStatus = statusFilter === 'all' || teacher.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div>
      <PageHeader
        title={t.teachers.title}
        subtitle={t.teachers.subtitle}
        action={can('teachers.create') &&
          <Button onClick={openAdd}>
            <UserPlus size={18} /> {t.teachers.add}
          </Button>
        }
      />

      {/* Filters */}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.teachers.searchPlaceholder}
            className="w-full rounded-lg border border-slate-300 py-2 pl-10 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
        >
          <option value="all">{t.common.allStatuses}</option>
          <option value="active">{t.status.active}</option>
          <option value="inactive">{t.status.inactive}</option>
        </select>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <Spinner />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<GraduationCap size={32} />}
            title={teachers.length ? t.common.nothingFoundTitle : t.teachers.emptyTitle}
            description={teachers.length ? t.common.nothingFoundBody : t.teachers.emptyBody}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full phone-cards" style={phoneCardLabels([t.common.name, t.common.contact, t.common.subject, t.teachers.groups, t.common.status, t.school.teacherAccount.column, t.common.actions])}>
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-6 py-3">{t.common.name}</th>
                  <th className="px-6 py-3">{t.common.contact}</th>
                  <th className="px-6 py-3">{t.common.subject}</th>
                  <th className="px-6 py-3">{t.teachers.groups}</th>
                  <th className="px-6 py-3">{t.common.status}</th>
                  <th className="px-6 py-3">{t.school.teacherAccount.column}</th>
                  <th className="px-6 py-3 text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((teacher) => {
                  const groups = getTeacherGroups(teacher.id);
                  return (
                    <tr key={teacher.id} className="transition hover:bg-slate-50/50">
                      <td data-phone="title" className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-100 text-sm font-semibold text-emerald-700">
                            {teacher.firstName[0]}
                            {teacher.lastName[0]}
                          </div>
                          <div>
                            <button
                              type="button"
                              onClick={() => navigate(`/teachers/${teacher.id}`)}
                              className="text-left font-medium text-slate-900 hover:text-sky-700 hover:underline"
                            >
                              {teacher.firstName} {teacher.lastName}
                            </button>
                            {teacher.email && <p className="text-xs text-slate-400">{teacher.email}</p>}
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-sm text-slate-600">
                        <p>{teacher.phone || '—'}</p>
                      </td>
                      <td className="px-6 py-4 text-sm text-slate-600">
                        {teacher.subjects.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {teacher.subjects.map((s) => (
                              <span key={s} className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                                {s}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-6 py-4 text-sm text-slate-600">
                        {groups.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {groups.map((g) => (
                              <span key={g.id} className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700">
                                {g.name}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <Badge status={teacher.status} />
                      </td>
                      <td data-phone="wide" className="px-6 py-4">
                          {teacher.userId ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge
                                status={teacher.loginStatus === 'active' ? 'active' : 'inactive'}
                                label={teacher.loginStatus === 'active' ? t.school.teacherAccount.active : t.school.teacherAccount.disabled}
                              />
                              {can('teachers.accounts') && (
                                <button
                                  onClick={async () => {
                                  if (!(await ask({ message: t.credentials.confirmChange(`${teacher.firstName} ${teacher.lastName}`.trim()), action: 'confirm' }))) return;
                                  void runAccountAction(teacher.id, () => schoolApi.resetTeacherPassword(teacher.id));
                                }}
                                  disabled={busyAccount === teacher.id}
                                  className="rounded-lg px-2 py-1 text-xs font-medium text-sky-600 transition hover:bg-sky-50"
                                >
                                  {t.credentials.changePassword}
                                </button>
                              )}
                              {can('teachers.accounts') && (
                                <button
                                  onClick={async () => {
                                    const next = teacher.loginStatus === 'active' ? 'disabled' : 'active';
                                    if (next === 'disabled' && !(await ask({ message: t.school.teacherAccount.confirmDisable, action: 'disable' }))) return;
                                    void runAccountAction(teacher.id, () => schoolApi.setTeacherLoginStatus(teacher.id, next));
                                  }}
                                  disabled={busyAccount === teacher.id}
                                  className="rounded-lg px-2 py-1 text-xs font-medium text-slate-500 transition hover:bg-slate-100"
                                >
                                  {teacher.loginStatus === 'active' ? t.school.teacherAccount.disable : t.school.teacherAccount.enable}
                                </button>
                              )}
                            </div>
                          ) : can('teachers.accounts') ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busyAccount === teacher.id}
                              onClick={() => runAccountAction(teacher.id, () => schoolApi.createTeacherLogin(teacher.id))}
                            >
                              {t.school.teacherAccount.create}
                            </Button>
                          ) : null}
                      </td>
                      <td data-phone="actions" className="px-6 py-4">
                        <div className="flex justify-end gap-1">
                          {can('teachers.update') && (
                            <button
                              onClick={() => openEdit(teacher)}
                              className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600"
                              title={t.common.edit}
                            >
                              <Pencil size={16} />
                            </button>
                          )}
                          {can('teachers.delete') && (
                            <button
                              onClick={() => handleDelete(teacher)}
                              className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600"
                              title={t.common.delete}
                            >
                              <Trash2 size={16} />
                            </button>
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

      <CredentialsModal credentials={credentials} onClose={() => setCredentials(null)} />

      {modal}
    </div>
  );
}
