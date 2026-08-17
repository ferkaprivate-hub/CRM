import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '@/lib/supabase';
import { logAction } from '@/lib/logger';
import { useAuth } from '@/lib/auth';
import { PageHeader, Button, Modal, Input, Select, Textarea, Badge, EmptyState, Spinner } from '@/components/ui';
import { UserPlus, Search, Pencil, Trash2, GraduationCap, Eye, X } from 'lucide-react';
import type { Teacher, TeacherInsert, TeacherStatus, Course, Settings as SettingsType } from '@/types/database';

const emptyForm: TeacherInsert = {
  first_name: '',
  last_name: '',
  email: '',
  phone: '',
  subject: '',
  subjects: [],
  status: 'active',
  notes: '',
};

export function Teachers() {
  const { organization } = useAuth();
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [settings, setSettings] = useState<SettingsType | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Teacher | null>(null);
  const [form, setForm] = useState<TeacherInsert>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchTeachers = async () => {
    setLoading(true);
    const { data, error } = await supabase.from('teachers').select('*').eq('organization_id', organization?.id).order('created_at', { ascending: false });
    if (error) setError(error.message);
    setTeachers(data ?? []);
    setLoading(false);
  };

  const fetchCourses = async () => {
    const { data } = await supabase.from('courses').select('*').eq('organization_id', organization?.id).eq('is_active', true).order('name');
    setCourses(data ?? []);
  };

  const fetchSettings = async () => {
    const { data } = await supabase.from('settings').select('*').eq('organization_id', organization?.id).maybeSingle();
    setSettings(data as SettingsType | null);
  };

  useEffect(() => {
    fetchTeachers();
    fetchCourses();
    fetchSettings();
  }, []);

  const openAdd = () => {
    setEditing(null);
    setForm(emptyForm);
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (t: Teacher) => {
    setEditing(t);
    setForm({
      first_name: t.first_name,
      last_name: t.last_name,
      email: t.email ?? '',
      phone: t.phone ?? '',
      subject: t.subject ?? '',
      subjects: t.subjects ?? [],
      status: t.status,
      notes: t.notes ?? '',
    });
    setError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);

    const payload = {
      ...form,
      email: form.email || null,
      phone: form.phone || null,
      subject: form.subjects[0] || null,
      subjects: form.subjects,
      notes: form.notes || null,
      organization_id: organization?.id,
    };

    let updateError: string | null = null;

    if (editing) {
      const { error } = await supabase.from('teachers').update(payload).eq('id', editing.id);
      if (error) {
        updateError = error.message;
        setError(error.message);
      } else {
        await logAction({
          entity_type: 'teacher',
          entity_id: editing.id,
          entity_name: `${form.first_name} ${form.last_name}`,
          action: 'updated',
          description: `Profile updated for teacher ${form.first_name} ${form.last_name}`,
        });
      }
    } else {
      const { data, error } = await supabase.from('teachers').insert(payload).select().single();
      if (error) {
        updateError = error.message;
        setError(error.message);
      } else {
        await logAction({
          entity_type: 'teacher',
          entity_id: data.id,
          entity_name: `${form.first_name} ${form.last_name}`,
          action: 'created',
          description: `New teacher ${form.first_name} ${form.last_name} added`,
        });
      }
    }

    setSaving(false);
    if (!updateError) {
      setModalOpen(false);
      fetchTeachers();
    }
  };

  const handleDelete = async (t: Teacher) => {
    if (!confirm('Remove this teacher? Groups assigned to them will be unassigned.')) return;
    await supabase.from('teachers').delete().eq('id', t.id);
    await logAction({
      entity_type: 'teacher',
      entity_id: t.id,
      entity_name: `${t.first_name} ${t.last_name}`,
      action: 'deleted',
      description: `Teacher ${t.first_name} ${t.last_name} removed`,
    });
    fetchTeachers();
  };

  const getTeacherGroups = (teacherId: string) =>
    courses.filter((c) => c.teacher_id === teacherId);

  const filtered = teachers.filter((t) => {
    const matchesSearch =
      !search ||
      `${t.first_name} ${t.last_name}`.toLowerCase().includes(search.toLowerCase()) ||
      t.email?.toLowerCase().includes(search.toLowerCase()) ||
      t.phone?.toLowerCase().includes(search.toLowerCase()) ||
      t.subjects.some((s) => s.toLowerCase().includes(search.toLowerCase()));
    const matchesStatus = statusFilter === 'all' || t.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div>
      <PageHeader
        title="Teachers"
        subtitle="Manage teacher profiles and their assigned groups."
        action={
          <Button onClick={openAdd}>
            <UserPlus size={18} /> Add Teacher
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
            placeholder="Search by name, email, phone, or subject..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-10 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <Spinner />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<GraduationCap size={32} />}
            title="No teachers yet"
            description="Add your first teacher to start assigning them to groups."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-6 py-3">Name</th>
                  <th className="px-6 py-3">Contact</th>
                  <th className="px-6 py-3">Subject</th>
                  <th className="px-6 py-3">Groups</th>
                  <th className="px-6 py-3">Status</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((t) => {
                  const groups = getTeacherGroups(t.id);
                  return (
                    <tr key={t.id} className="transition hover:bg-slate-50/50">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-100 text-sm font-semibold text-emerald-700">
                            {t.first_name[0]}
                            {t.last_name[0]}
                          </div>
                          <div>
                            <p className="font-medium text-slate-900">
                              {t.first_name} {t.last_name}
                            </p>
                            {t.email && <p className="text-xs text-slate-400">{t.email}</p>}
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-sm text-slate-600">
                        <p>{t.phone || '—'}</p>
                      </td>
                      <td className="px-6 py-4 text-sm text-slate-600">
                        {t.subjects.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {t.subjects.map((s) => (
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
                        <Badge status={t.status} />
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex justify-end gap-1">
                          <button
                            onClick={() => openEdit(t)}
                            className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600"
                            title="Edit"
                          >
                            <Pencil size={16} />
                          </button>
                          <button
                            onClick={() => handleDelete(t)}
                            className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600"
                            title="Delete"
                          >
                            <Trash2 size={16} />
                          </button>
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

      {/* Add/Edit Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Teacher' : 'Add Teacher'} size="lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input label="First Name *" required value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} />
            <Input label="Last Name *" required value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} />
            <Input label="Email" type="email" value={form.email ?? ''} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <Input label="Phone" value={form.phone ?? ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            <Select label="Status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as TeacherStatus })}>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </Select>
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">Subjects</label>
            <p className="mb-2 text-xs text-slate-500">Select all subjects this teacher can teach. Only teachers assigned to a subject will appear when creating a group with that subject.</p>
            <div className="flex flex-wrap gap-2">
              {(settings?.subjects ?? []).map((s) => {
                const selected = form.subjects.includes(s);
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setForm({ ...form, subjects: selected ? form.subjects.filter((x) => x !== s) : [...form.subjects, s] })}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition ${selected ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}`}
                  >
                    {s}
                    {selected && <X size={12} />}
                  </button>
                );
              })}
              {(settings?.subjects ?? []).length === 0 && (
                <p className="text-sm text-slate-400">No subjects configured. Add them in Settings → Subjects.</p>
              )}
            </div>
          </div>
          <Textarea label="Notes" rows={3} value={form.notes ?? ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Teacher'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
