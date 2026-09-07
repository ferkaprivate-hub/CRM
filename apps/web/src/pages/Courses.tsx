import { useEffect, useState, type FormEvent } from 'react';
import { coursesApi } from '@/api/resources';
import { useCourses, useEnrollments, useOffices, useRefresh, useSettings, useTeachers } from '@/queries/hooks';
import { FINANCE_KEYS } from '@/queries/keys';
import { ApiError } from '@/api/http';
import { formatCurrency } from '@/lib/format';
import { PageHeader, Button, Modal, Input, Select, Textarea, Badge, EmptyState, Spinner } from '@/components/ui';
import { BookPlus, Search, Pencil, Trash2, BookOpen, Users, Eye } from 'lucide-react';
import { CourseDetail } from '@/pages/CourseDetail';
import type { Course, CourseInsert } from '@/types/database';

const emptyForm: CourseInsert = {
  name: '',
  description: '',
  level: null,
  subject: null,
  teacherId: null,
  schedule: '',
  capacity: null,
  monthlyFee: 0,
  startDate: '',
  endDate: '',
  isActive: true,
  officeId: null,
};

interface CoursesProps {
  initialDetailId?: string | null;
  onDetailConsumed?: () => void;
}

export function Courses({ initialDetailId, onDetailConsumed }: CoursesProps = {}) {
  const { data: courseData, isLoading: loading } = useCourses({ pageSize: 100 });
  const courses = courseData?.items ?? [];
  const { data: enrollmentData } = useEnrollments({ pageSize: 100 });
  const enrollments = enrollmentData?.items ?? [];
  const { data: officeData } = useOffices({ pageSize: 100 });
  const offices = officeData?.items ?? [];
  const { data: teacherData } = useTeachers({ pageSize: 100 });
  const teachers = teacherData?.items ?? [];
  const { data: settings } = useSettings();
  // A group's monthly fee is the base of every bill on it, so changing one
  // moves debtors and the dashboard as well as this list.
  const refresh = useRefresh(FINANCE_KEYS);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Course | null>(null);
  const [form, setForm] = useState<CourseInsert>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [officeFilter, setOfficeFilter] = useState<string>('all');

  useEffect(() => {
    if (initialDetailId) {
      setDetailId(initialDetailId);
      onDetailConsumed?.();
    }
  }, [initialDetailId]);


  const openAdd = () => {
    setEditing(null);
    setForm(emptyForm);
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (c: Course) => {
    setEditing(c);
    setForm({
      ...c,
      startDate: c.startDate ?? '',
      endDate: c.endDate ?? '',
      description: c.description ?? '',
      teacherId: c.teacherId ?? null,
      subject: c.subject ?? null,
      schedule: c.schedule ?? '',
      level: c.level,
      capacity: c.capacity,
    });
    setError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);

    const _selectedTeacher = teachers.find((t) => t.id === form.teacherId);
    const payload = {
      ...form,
      startDate: form.startDate || null,
      endDate: form.endDate || null,
      description: form.description || null,
      teacherId: form.teacherId || null,
      subject: form.subject || null,
      schedule: form.schedule || null,
      level: form.level || null,
      capacity: form.capacity || null,
    };

    try {
      if (editing) {
        await coursesApi.update(editing.id, payload);
      } else {
        await coursesApi.create(payload);
      }
      setModalOpen(false);
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save the group.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (c: Course) => {
    if (!confirm('Delete this group? Enrollments and payment records linked to it will also be removed.')) return;
    await coursesApi.remove(c.id);
    void refresh();
  };

  const getEnrollmentCount = (courseId: string) =>
    enrollments.filter((e) => e.courseId === courseId && e.status === 'active').length;

  const filtered = courses.filter(
    (c) =>
      (!search ||
        c.name.toLowerCase().includes(search.toLowerCase()) ||
        c.teacherName?.toLowerCase().includes(search.toLowerCase()) ||
        c.subject?.toLowerCase().includes(search.toLowerCase())) &&
      (officeFilter === 'all' || c.officeId === officeFilter)
  );

  if (detailId) {
    return (
      <CourseDetail
        courseId={detailId}
        onBack={() => { setDetailId(null); void refresh(); }}
        onEdit={(c) => openEdit(c)}
      />
    );
  }

  return (
    <div>
      <PageHeader
        title="Groups"
        subtitle="Manage course groups, schedules, and tuition fees."
        action={
          <Button onClick={openAdd}>
            <BookPlus size={18} /> Add Group
          </Button>
        }
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search groups or teachers..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-10 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
          />
        </div>
        <select
          value={officeFilter}
          onChange={(e) => setOfficeFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
        >
          <option value="all">All Offices</option>
          {offices.map((o) => (
            <option key={o.id} value={o.id}>{o.name}</option>
          ))}
        </select>
      </div>

      {loading ? (
        <Spinner />
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <EmptyState
            icon={<BookOpen size={32} />}
            title="No groups yet"
            description="Create your first group to start enrolling students and generating payment records."
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((c) => {
            const count = getEnrollmentCount(c.id);
            const full = c.capacity !== null && count >= c.capacity;
            return (
              <div
                key={c.id}
                className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:shadow-md cursor-pointer"
                onClick={() => setDetailId(c.id)}
              >
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <h3 className="text-base font-semibold text-slate-900">{c.name}</h3>
                    <div className="mt-1 flex items-center gap-2">
                      {c.subject && <Badge status="active" label={c.subject} />}
                      {c.level && <Badge status={c.level} />}
                      {c.officeName && <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700">{c.officeName}</span>}
                    </div>
                  </div>
                  {!c.isActive && <Badge status="inactive" label="inactive" />}
                </div>

                {c.description && <p className="mt-3 text-sm text-slate-500 line-clamp-2">{c.description}</p>}

                <div className="mt-4 space-y-2 text-sm">
                  {c.teacherName && (
                    <div className="flex items-center gap-2 text-slate-600">
                      <Users size={15} className="text-slate-400" />
                      {c.teacherName}
                    </div>
                  )}
                  {c.schedule && (
                    <div className="flex items-center gap-2 text-slate-600">
                      <BookOpen size={15} className="text-slate-400" />
                      {c.schedule}
                    </div>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4">
                  <div>
                    <p className="text-lg font-bold text-slate-900">{formatCurrency(Number(c.monthlyFee))}<span className="text-xs font-normal text-slate-400">/mo</span></p>
                    <p className="text-xs text-slate-500">
                      {count}{c.capacity ? `/${c.capacity}` : ''} enrolled {full && <span className="text-rose-500">— full</span>}
                    </p>
                  </div>
                  <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
                    <button onClick={() => setDetailId(c.id)} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600" title="View details">
                      <Eye size={16} />
                    </button>
                    <button onClick={() => openEdit(c)} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600" title="Edit">
                      <Pencil size={16} />
                    </button>
                    <button onClick={() => handleDelete(c)} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600" title="Delete">
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Group' : 'Add Group'} size="lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input label="Group Name *" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Textarea label="Description" rows={2} value={form.description ?? ''} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select label="Subject" value={form.subject ?? ''} onChange={(e) => setForm({ ...form, subject: e.target.value || null, teacherId: null })}>
              <option value="">Not specified</option>
              {settings?.subjects.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </Select>
            <Select label="Teacher" value={form.teacherId ?? ''} onChange={(e) => setForm({ ...form, teacherId: e.target.value || null })}>
              <option value="">No teacher assigned</option>
              {teachers
                .filter((t) => !form.subject || t.subjects.includes(form.subject))
                .map((t) => (
                  <option key={t.id} value={t.id}>{t.firstName} {t.lastName}</option>
                ))}
            </Select>
            <Input label="Schedule (e.g. Mon/Wed 10:00–11:30)" value={form.schedule ?? ''} onChange={(e) => setForm({ ...form, schedule: e.target.value })} />
            <Input label="Capacity" type="number" min={0} value={form.capacity ?? ''} onChange={(e) => setForm({ ...form, capacity: e.target.value ? parseInt(e.target.value) : null })} />
            <Input label="Monthly Fee (so'm) *" type="number" step="1" min={0} required value={form.monthlyFee} onChange={(e) => setForm({ ...form, monthlyFee: parseFloat(e.target.value) || 0 })} />
            <Select label="Office" value={form.officeId ?? ''} onChange={(e) => setForm({ ...form, officeId: e.target.value || null })}>
              <option value="">No office</option>
              {offices.map((o) => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </Select>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500" />
                Group is active
              </label>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input label="Start Date" type="date" value={form.startDate ?? ''} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
            <Input label="End Date" type="date" value={form.endDate ?? ''} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
          </div>
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Group'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
