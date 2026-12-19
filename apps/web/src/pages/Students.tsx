import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { enrollmentsApi, studentsApi } from '@/api/resources';
import { useAllCourses, useAllOffices, useDebouncedValue, useRefresh, useSettings, useStudents } from '@/queries/hooks';
import { FINANCE_KEYS } from '@/queries/keys';
import { ApiError } from '@/api/http';
import { PageHeader, Button, Modal, Input, Select, Textarea, Badge, EmptyState, Spinner } from '@/components/ui';
import { Pagination } from '@/components/Pagination';
import { usePages, useWithin } from '@/lib/usePages';
import { UserPlus, Search, Pencil, Trash2, Users, Eye, X } from 'lucide-react';
import { StudentDetail } from '@/pages/StudentDetail';
import type { Student, StudentInsert, StudentStatus, Gender } from '@/types/database';
import { useI18n } from '@/i18n';
import { useCan } from '@/lib/permissions';
import { useAuth } from '@/lib/auth';
import { currentDate, formatContactPhone } from '@edu/core';
import { GroupFullNote } from '@/components/GroupFullNote';
import { ask } from '@/lib/feedback';
import { phoneCardLabels } from '@/lib/phoneCards';

const emptyForm: StudentInsert = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  dateOfBirth: '',
  gender: null,
  address: '',
  guardianName: '',
  guardianPhone: '',
  status: 'active',
  notes: '',
  officeId: null,
  subjects: [],
};

interface StudentsProps {
  initialDetailId?: string | null;
  onDetailConsumed?: () => void;
}

export function Students({ initialDetailId, onDetailConsumed }: StudentsProps = {}) {
  const can = useCan();
  const { t } = useI18n();
  const { organization } = useAuth();
  const isSchool = organization?.type === 'private_school';
  const { data: offices = [] } = useAllOffices();
  const { data: settings } = useSettings();
  // Removing a student takes their enrollments and payments with it, so the
  // whole financial family is refreshed, not just the list on this page.
  const refresh = useRefresh(FINANCE_KEYS);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [officeFilter, setOfficeFilter] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Student | null>(null);
  // The groups to choose from in the Add window; nothing else here needs them.
  const { data: courses = [], isLoading: coursesLoading } = useAllCourses(modalOpen && !editing);
  const [form, setForm] = useState<StudentInsert>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The id lives in the URL, so a student can be linked to — from the task
  // list, from global search, or from a pasted address — and the back button
  // leaves the profile instead of the page.
  const navigate = useNavigate();
  const { id: routeId } = useParams<{ id: string }>();
  const detailId = routeId ?? null;
  const openDetail = (id: string) => navigate(`/students/${id}`);

  useEffect(() => {
    if (initialDetailId) {
      navigate(`/students/${initialDetailId}`);
      onDetailConsumed?.();
    }
  }, [initialDetailId, navigate]);
  // The window belongs to the page it was opened on: the browser's Back leaves both.
  useEffect(() => setModalOpen(false), [detailId]);
  useEffect(() => {
    if (!modalOpen || !detailId) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setModalOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [modalOpen, detailId]);
  const [selectedCourseId, setSelectedCourseId] = useState('');
  // A centre asks for the day the student starts in the chosen group; billing counts from it.
  const [enrollStart, setEnrollStart] = useState('');

  // The server searches, filters and pages: a centre has more students than a
  // browser should load, and only the first 100 of them used to be here.
  const pages = usePages();
  const term = useDebouncedValue(search.trim());
  const filtering = Boolean(term) || statusFilter !== 'all' || officeFilter !== 'all';
  const { data, isLoading: loading, isPlaceholderData: turning } = useStudents(
    {
      page: pages.page,
      pageSize: pages.perPage,
      search: term || undefined,
      status: statusFilter === 'all' ? undefined : statusFilter,
      officeId: officeFilter === 'all' ? undefined : officeFilter,
    },
    !detailId,
  );
  useWithin(pages, data?.total);

  const openAdd = () => {
    setEditing(null);
    setForm(emptyForm);
    setSelectedCourseId('');
    setEnrollStart('');
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (s: Student) => {
    setEditing(s);
    // Field by field, not `{ ...s }`: the row also carries id, fullName,
    // officeName and createdAt, which the API rejects on an update — a spread
    // gets past the type check (excess-property checks skip spreads) and
    // every save came back as a 400.
    setForm({
      firstName: s.firstName,
      lastName: s.lastName,
      email: s.email ?? '',
      phone: s.phone ?? '',
      dateOfBirth: s.dateOfBirth ?? '',
      gender: s.gender,
      address: s.address ?? '',
      guardianName: s.guardianName ?? '',
      guardianPhone: s.guardianPhone ?? '',
      status: s.status,
      notes: s.notes ?? '',
      officeId: s.officeId,
      subjects: s.subjects ?? [],
    });
    setSelectedCourseId('');
    setError(null);
    setModalOpen(true);
  };

  // When a group is selected during student creation, auto-add that group's subject to the student's subjects
  const handleCourseSelect = (courseId: string) => {
    setSelectedCourseId(courseId);
    if (!courseId) return;
    const course = courses.find((c) => c.id === courseId);
    if (course?.subject && !(form.subjects ?? []).includes(course.subject)) {
      setForm({ ...form, subjects: [...(form.subjects ?? []), course.subject] });
    }
  };

  const toggleSubject = (s: string) => {
    setForm((prev) => ({
      ...prev,
      subjects: (prev.subjects ?? []).includes(s) ? (prev.subjects ?? []).filter((x) => x !== s) : [...(prev.subjects ?? []), s],
    }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing && selectedCourseId && !isSchool && !enrollStart) {
      setError(t.groupDetail.startDateRequired);
      return;
    }
    setSaving(true);
    setError(null);

    // No stripping of id/createdAt/office any more: the form is typed as a
    // create body, which simply has no such fields to strip.
    const payload = {
      ...form,
      dateOfBirth: form.dateOfBirth || null,
      email: form.email || null,
      phone: form.phone || null,
      address: form.address || null,
      guardianName: form.guardianName || null,
      guardianPhone: form.guardianPhone || null,
      notes: form.notes || null,
      subjects: form.subjects ?? [],
    };

    try {
      if (editing) {
        await studentsApi.update(editing.id, payload);
      } else {
        const created = await studentsApi.create(payload);
        if (selectedCourseId) {
          const _course = courses.find((c) => c.id === selectedCourseId);
          await enrollmentsApi.create({
            studentId: created.id,
            courseId: selectedCourseId,
            enrollmentDate: isSchool ? currentDate('Asia/Tashkent') : enrollStart,
            status: 'active',
            // Null means "use the group fee". Sending the course fee here would
            // freeze it, so a later fee change would not reach this student.
            individualMonthlyFee: null,
          });
        }
      }
      setModalOpen(false);
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.students.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (s: Student) => {
    if (!(await ask({ message: t.students.confirmDelete, action: 'delete' }))) return;
    await studentsApi.remove(s.id);
    await refresh();
  };

  // One window for both: over the list, and over a student's own page.
  const editModal = (
    <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? t.students.editTitle : t.students.add} size="lg">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input label={`${t.common.firstName} *`} required value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
          <Input label={`${t.common.lastName} *`} required value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
          <Input label={t.common.email} type="email" value={form.email ?? ''} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <Input label={t.common.phone} type="tel" inputMode="tel" placeholder="+998 90 123 45 67" hint={t.students.phoneHint} value={form.phone ?? ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <Input label={t.students.dateOfBirth} type="date" value={form.dateOfBirth ?? ''} onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })} />
          <Select label={t.students.gender} value={form.gender ?? ''} onChange={(e) => setForm({ ...form, gender: (e.target.value || null) as Gender })}>
            <option value="">{t.common.notSpecified}</option>
            <option value="male">{t.gender.male}</option>
            <option value="female">{t.gender.female}</option>
            <option value="other">{t.gender.other}</option>
          </Select>
          <Input label={t.students.guardianName} value={form.guardianName ?? ''} onChange={(e) => setForm({ ...form, guardianName: e.target.value })} />
          <Input label={t.students.guardianPhone} type="tel" inputMode="tel" placeholder="+998 90 123 45 67" value={form.guardianPhone ?? ''} onChange={(e) => setForm({ ...form, guardianPhone: e.target.value })} />
          <Select label={t.common.status} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as StudentStatus })}>
            <option value="active">{t.status.active}</option>
            <option value="inactive">{t.status.inactive}</option>
            <option value="graduated">{t.status.graduated}</option>
          </Select>
          <Select label={t.common.office} value={form.officeId ?? ''} onChange={(e) => setForm({ ...form, officeId: e.target.value || null })}>
            <option value="">{t.common.noOffice}</option>
            {offices.map((o) => (
              <option key={o.id} value={o.id}>{o.name}</option>
            ))}
          </Select>
        </div>
        {!editing && (coursesLoading || courses.length > 0) && (
          <Select label={t.students.assignGroup} value={selectedCourseId} onChange={(e) => handleCourseSelect(e.target.value)}>
            <option value="">{coursesLoading ? t.common.loading : t.students.noGroupYet}</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>{c.name}{c.subject ? ` (${c.subject})` : ''}</option>
            ))}
          </Select>
        )}
        {!editing && selectedCourseId && !isSchool && (
          <div>
            <Input
              label={`${t.groupDetail.startDate} *`}
              type="date"
              required
              min={courses.find((c) => c.id === selectedCourseId)?.startDate ?? undefined}
              value={enrollStart}
              onChange={(e) => setEnrollStart(e.target.value)}
            />
            <p className="mt-1 text-xs text-slate-500">{t.groupDetail.startDateHint}</p>
          </div>
        )}
        {!editing && selectedCourseId && <GroupFullNote course={courses.find((c) => c.id === selectedCourseId)} />}
        <div>
          <label className="mb-1.5 block text-sm font-medium text-slate-700">{t.common.subjects}</label>
          <p className="mb-2 text-xs text-slate-500">{t.students.subjectsHint}</p>
          <div className="flex flex-wrap gap-2">
            {(settings?.subjects ?? []).map((s) => {
              const selected = (form.subjects ?? []).includes(s);
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => toggleSubject(s)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition ${selected ? 'border-sky-300 bg-sky-50 text-sky-700' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}`}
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
        <Input label={t.common.address} value={form.address ?? ''} onChange={(e) => setForm({ ...form, address: e.target.value })} />
        <Textarea label={t.common.notes} rows={3} value={form.notes ?? ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>{t.common.cancel}</Button>
          <Button type="submit" disabled={saving}>{saving ? t.common.saving : editing ? t.common.saveChanges : t.students.add}</Button>
        </div>
      </form>
    </Modal>
  );

  if (detailId) {
    return (
      <>
        <StudentDetail
          studentId={detailId}
          onBack={() => { navigate('/students'); void refresh(); }}
          onEdit={(s) => openEdit(s)}
        />
        {editModal}
      </>
    );
  }

  return (
    // Room below the list from `lg` up, where the support chat button floats over the corner (as on Groups).
    <div className="lg:pb-20">
      <PageHeader
        title={t.students.title}
        subtitle={t.students.subtitle}
        action={can('students.create') &&
          <Button onClick={openAdd}>
            <UserPlus size={18} /> {t.students.add}
          </Button>
        }
      />

      {/* Filters */}
      <div ref={pages.top} className="mb-4 flex scroll-mt-[calc(5rem_+_var(--safe-top))] flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              pages.restart();
            }}
            maxLength={100}
            placeholder={t.students.searchPlaceholder}
            className="w-full rounded-lg border border-slate-300 py-2 pl-10 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            pages.restart();
          }}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
        >
          <option value="all">{t.common.allStatuses}</option>
          <option value="active">{t.status.active}</option>
          <option value="inactive">{t.status.inactive}</option>
          <option value="graduated">{t.status.graduated}</option>
        </select>
        <select
          value={officeFilter}
          onChange={(e) => {
            setOfficeFilter(e.target.value);
            pages.restart();
          }}
          className="max-w-[16rem] truncate rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
        >
          <option value="all">{t.common.allOffices}</option>
          {offices.map((o) => (
            <option key={o.id} value={o.id}>{o.name}</option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading || !data ? (
          <Spinner />
        ) : data.total === 0 ? (
          <EmptyState
            icon={<Users size={32} />}
            title={filtering ? t.common.nothingFoundTitle : t.students.emptyTitle}
            description={filtering ? t.common.nothingFoundBody : t.students.emptyBody}
          />
        ) : (
          <div className={`overflow-x-auto transition-opacity ${turning ? 'pointer-events-none opacity-50 delay-150' : ''}`}>
            <table className="w-full phone-cards" style={phoneCardLabels([t.common.name, t.common.contact, t.common.subjects, t.common.office, t.common.status, t.common.actions])}>
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-6 py-3">{t.common.name}</th>
                  <th className="px-6 py-3">{t.common.contact}</th>
                  <th className="px-6 py-3">{t.common.subjects}</th>
                  <th className="px-6 py-3">{t.common.office}</th>
                  <th className="px-6 py-3">{t.common.status}</th>
                  <th className="px-6 py-3 text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((s) => (
                  <tr key={s.id} className="cursor-pointer transition hover:bg-slate-50/50" onClick={() => openDetail(s.id)}>
                    <td data-phone="title" className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-sky-100 text-sm font-semibold text-sky-700">
                          {s.firstName[0]}
                          {s.lastName[0]}
                        </div>
                        <div>
                          <p className="font-medium text-slate-900">
                            {s.firstName} {s.lastName}
                          </p>
                          {s.email && <p className="text-xs text-slate-400">{s.email}</p>}
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-600">
                      <p>{formatContactPhone(s.phone) || '—'}</p>
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-600">
                      {s.subjects && s.subjects.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {s.subjects.map((subj) => (
                            <span key={subj} className="inline-flex items-center rounded-md bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700">{subj}</span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-600">
                      <span className="inline-flex items-center gap-1.5 rounded-md bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700">{s.officeName ?? '—'}</span>
                    </td>
                    <td className="px-6 py-4">
                      <Badge status={s.status} />
                    </td>
                    <td data-phone="actions" className="px-6 py-4">
                      <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => openDetail(s.id)}
                          className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600"
                          title={t.common.viewDetails}
                        >
                          <Eye size={16} />
                        </button>
                        {can('students.update') && (
                          <button
                            onClick={() => openEdit(s)}
                            className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600"
                            title={t.common.edit}
                          >
                            <Pencil size={16} />
                          </button>
                        )}
                        {can('students.delete') && (
                          <button
                            onClick={() => handleDelete(s)}
                            className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600"
                            title={t.common.delete}
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && data.total > 0 && <Pagination {...pages} total={data.total} />}
      </div>

      {editModal}
    </div>
  );
}
