import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '@/lib/supabase';
import { formatCurrency } from '@/lib/format';
import { logAction } from '@/lib/logger';
import { useAuth } from '@/lib/auth';
import { PageHeader, Button, Modal, Input, Select, Textarea, Badge, EmptyState, Spinner } from '@/components/ui';
import { BookPlus, Search, Pencil, Trash2, BookOpen, Users, Eye } from 'lucide-react';
import { CourseDetail } from '@/pages/CourseDetail';
import type { Course, CourseInsert, Enrollment, Office, Settings as SettingsType, Teacher } from '@/types/database';

const emptyForm: CourseInsert = {
  name: '',
  description: '',
  level: null,
  subject: null,
  teacher_name: '',
  teacher_id: null,
  schedule: '',
  capacity: null,
  monthly_fee: 0,
  start_date: '',
  end_date: '',
  is_active: true,
  office_id: null,
};

interface CoursesProps {
  initialDetailId?: string | null;
  onDetailConsumed?: () => void;
}

export function Courses({ initialDetailId, onDetailConsumed }: CoursesProps = {}) {
  const { organization } = useAuth();
  const [courses, setCourses] = useState<Course[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Course | null>(null);
  const [form, setForm] = useState<CourseInsert>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [offices, setOffices] = useState<Office[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [officeFilter, setOfficeFilter] = useState<string>('all');
  const [settings, setSettings] = useState<SettingsType | null>(null);

  useEffect(() => {
    if (initialDetailId) {
      setDetailId(initialDetailId);
      onDetailConsumed?.();
    }
  }, [initialDetailId]);

  const fetchData = async () => {
    setLoading(true);
    const [coursesRes, enrollmentsRes, officesRes, settingsRes, teachersRes] = await Promise.all([
      supabase.from('courses').select('*, office:offices(*), teacher:teachers(*)').eq('organization_id', organization?.id).order('created_at', { ascending: false }),
      supabase.from('enrollments').select('*').eq('organization_id', organization?.id),
      supabase.from('offices').select('*').eq('organization_id', organization?.id).eq('is_active', true).order('name'),
      supabase.from('settings').select('*').eq('organization_id', organization?.id).maybeSingle(),
      supabase.from('teachers').select('*').eq('organization_id', organization?.id).order('first_name'),
    ]);
    setCourses(coursesRes.data ?? []);
    setEnrollments(enrollmentsRes.data ?? []);
    setOffices(officesRes.data ?? []);
    setSettings(settingsRes.data as SettingsType | null);
    setTeachers(teachersRes.data ?? []);
    setLoading(false);
  };

  useEffect(() => {
    fetchData();
  }, []);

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
      start_date: c.start_date ?? '',
      end_date: c.end_date ?? '',
      description: c.description ?? '',
      teacher_name: c.teacher_name ?? '',
      teacher_id: c.teacher_id ?? null,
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

    const selectedTeacher = teachers.find((t) => t.id === form.teacher_id);
    const payload = {
      ...form,
      start_date: form.start_date || null,
      end_date: form.end_date || null,
      description: form.description || null,
      teacher_name: selectedTeacher ? `${selectedTeacher.first_name} ${selectedTeacher.last_name}` : null,
      teacher_id: form.teacher_id || null,
      subject: form.subject || null,
      schedule: form.schedule || null,
      level: form.level || null,
      capacity: form.capacity || null,
      organization_id: organization?.id,
    };

    let updateError: string | null = null;

    if (editing) {
      const { error } = await supabase.from('courses').update(payload).eq('id', editing.id);
      if (error) {
        updateError = error.message;
        setError(error.message);
      } else {
        await logAction({
          entity_type: 'course',
          entity_id: editing.id,
          entity_name: form.name,
          action: 'updated',
          description: `Group "${form.name}" updated`,
        });
      }
    } else {
      const { data, error } = await supabase.from('courses').insert(payload).select().single();
      if (error) {
        updateError = error.message;
        setError(error.message);
      } else {
        await logAction({
          entity_type: 'course',
          entity_id: data.id,
          entity_name: form.name,
          action: 'created',
          description: `New group "${form.name}" created`,
        });
      }
    }

    setSaving(false);
    if (!updateError) {
      setModalOpen(false);
      fetchData();
    }
  };

  const handleDelete = async (c: Course) => {
    if (!confirm('Delete this group? Enrollments and payment records linked to it will also be removed.')) return;
    await supabase.from('courses').delete().eq('id', c.id);
    await logAction({
      entity_type: 'course',
      entity_id: c.id,
      entity_name: c.name,
      action: 'deleted',
      description: `Group "${c.name}" deleted`,
    });
    fetchData();
  };

  const getEnrollmentCount = (courseId: string) =>
    enrollments.filter((e) => e.course_id === courseId && e.status === 'active').length;

  const filtered = courses.filter(
    (c) =>
      (!search ||
        c.name.toLowerCase().includes(search.toLowerCase()) ||
        c.teacher_name?.toLowerCase().includes(search.toLowerCase()) ||
        c.subject?.toLowerCase().includes(search.toLowerCase())) &&
      (officeFilter === 'all' || c.office_id === officeFilter)
  );

  if (detailId) {
    return (
      <CourseDetail
        courseId={detailId}
        onBack={() => { setDetailId(null); fetchData(); }}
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
                      {c.office && <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700">{c.office.name}</span>}
                    </div>
                  </div>
                  {!c.is_active && <Badge status="inactive" label="inactive" />}
                </div>

                {c.description && <p className="mt-3 text-sm text-slate-500 line-clamp-2">{c.description}</p>}

                <div className="mt-4 space-y-2 text-sm">
                  {c.teacher_name && (
                    <div className="flex items-center gap-2 text-slate-600">
                      <Users size={15} className="text-slate-400" />
                      {c.teacher_name}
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
                    <p className="text-lg font-bold text-slate-900">{formatCurrency(Number(c.monthly_fee))}<span className="text-xs font-normal text-slate-400">/mo</span></p>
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
            <Select label="Subject" value={form.subject ?? ''} onChange={(e) => setForm({ ...form, subject: e.target.value || null, teacher_id: null })}>
              <option value="">Not specified</option>
              {settings?.subjects.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </Select>
            <Select label="Teacher" value={form.teacher_id ?? ''} onChange={(e) => setForm({ ...form, teacher_id: e.target.value || null })}>
              <option value="">No teacher assigned</option>
              {teachers
                .filter((t) => !form.subject || t.subjects.includes(form.subject))
                .map((t) => (
                  <option key={t.id} value={t.id}>{t.first_name} {t.last_name}</option>
                ))}
            </Select>
            <Input label="Schedule (e.g. Mon/Wed 10:00–11:30)" value={form.schedule ?? ''} onChange={(e) => setForm({ ...form, schedule: e.target.value })} />
            <Input label="Capacity" type="number" min={0} value={form.capacity ?? ''} onChange={(e) => setForm({ ...form, capacity: e.target.value ? parseInt(e.target.value) : null })} />
            <Input label="Monthly Fee (so'm) *" type="number" step="1" min={0} required value={form.monthly_fee} onChange={(e) => setForm({ ...form, monthly_fee: parseFloat(e.target.value) || 0 })} />
            <Select label="Office" value={form.office_id ?? ''} onChange={(e) => setForm({ ...form, office_id: e.target.value || null })}>
              <option value="">No office</option>
              {offices.map((o) => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </Select>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500" />
                Group is active
              </label>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input label="Start Date" type="date" value={form.start_date ?? ''} onChange={(e) => setForm({ ...form, start_date: e.target.value })} />
            <Input label="End Date" type="date" value={form.end_date ?? ''} onChange={(e) => setForm({ ...form, end_date: e.target.value })} />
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
