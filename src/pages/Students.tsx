import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '@/lib/supabase';
import { formatDate } from '@/lib/format';
import { logAction } from '@/lib/logger';
import { useAuth } from '@/lib/auth';
import { PageHeader, Button, Modal, Input, Select, Textarea, Badge, EmptyState, Spinner } from '@/components/ui';
import { UserPlus, Search, Pencil, Trash2, Users, Eye, X } from 'lucide-react';
import { StudentDetail } from '@/pages/StudentDetail';
import type { Student, StudentInsert, StudentStatus, Gender, Office, Course, Settings as SettingsType } from '@/types/database';

const emptyForm: StudentInsert = {
  first_name: '',
  last_name: '',
  email: '',
  phone: '',
  date_of_birth: '',
  gender: null,
  address: '',
  guardian_name: '',
  guardian_phone: '',
  status: 'active',
  notes: '',
  office_id: null,
  subjects: [],
};

interface StudentsProps {
  initialDetailId?: string | null;
  onDetailConsumed?: () => void;
}

export function Students({ initialDetailId, onDetailConsumed }: StudentsProps = {}) {
  const { organization } = useAuth();
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Student | null>(null);
  const [form, setForm] = useState<StudentInsert>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);

  useEffect(() => {
    if (initialDetailId) {
      setDetailId(initialDetailId);
      onDetailConsumed?.();
    }
  }, [initialDetailId]);
  const [offices, setOffices] = useState<Office[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [settings, setSettings] = useState<SettingsType | null>(null);
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [officeFilter, setOfficeFilter] = useState<string>('all');

  const fetchStudents = async () => {
    setLoading(true);
    const { data, error } = await supabase.from('students').select('*, office:offices(*)').eq('organization_id', organization?.id).order('created_at', { ascending: false });
    if (error) setError(error.message);
    setStudents(data ?? []);
    setLoading(false);
  };

  const fetchOffices = async () => {
    const { data } = await supabase.from('offices').select('*').eq('organization_id', organization?.id).eq('is_active', true).order('name');
    setOffices(data ?? []);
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
    fetchStudents();
    fetchOffices();
    fetchCourses();
    fetchSettings();
  }, []);

  const openAdd = () => {
    setEditing(null);
    setForm(emptyForm);
    setSelectedCourseId('');
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (s: Student) => {
    setEditing(s);
    setForm({ ...s, date_of_birth: s.date_of_birth ?? '', subjects: s.subjects ?? [] });
    setSelectedCourseId('');
    setError(null);
    setModalOpen(true);
  };

  // When a group is selected during student creation, auto-add that group's subject to the student's subjects
  const handleCourseSelect = (courseId: string) => {
    setSelectedCourseId(courseId);
    if (!courseId) return;
    const course = courses.find((c) => c.id === courseId);
    if (course?.subject && !form.subjects.includes(course.subject)) {
      setForm({ ...form, subjects: [...form.subjects, course.subject] });
    }
  };

  const toggleSubject = (s: string) => {
    setForm((prev) => ({
      ...prev,
      subjects: prev.subjects.includes(s) ? prev.subjects.filter((x) => x !== s) : [...prev.subjects, s],
    }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);

    const { id: _id, created_at: _ca, office: _off, ...cleanForm } = form;
    const payload = {
      ...cleanForm,
      date_of_birth: form.date_of_birth || null,
      email: form.email || null,
      phone: form.phone || null,
      address: form.address || null,
      guardian_name: form.guardian_name || null,
      guardian_phone: form.guardian_phone || null,
      notes: form.notes || null,
      subjects: form.subjects,
      organization_id: organization?.id,
    };

    let updateError: string | null = null;

    if (editing) {
      const { error } = await supabase.from('students').update(payload).eq('id', editing.id);
      if (error) {
        updateError = error.message;
        setError(error.message);
      } else {
        await logAction({
          entity_type: 'student',
          entity_id: editing.id,
          entity_name: `${form.first_name} ${form.last_name}`,
          action: 'updated',
          description: `Profile updated for ${form.first_name} ${form.last_name}`,
        });
      }
    } else {
      const { data, error } = await supabase.from('students').insert(payload).select().single();
      if (error) {
        updateError = error.message;
        setError(error.message);
      } else {
        await logAction({
          entity_type: 'student',
          entity_id: data.id,
          entity_name: `${form.first_name} ${form.last_name}`,
          action: 'created',
          description: `New student ${form.first_name} ${form.last_name} added`,
        });
        if (selectedCourseId) {
          const course = courses.find((c) => c.id === selectedCourseId);
          await supabase.from('enrollments').insert({
            student_id: data.id,
            course_id: selectedCourseId,
            enrollment_date: new Date().toISOString().slice(0, 10),
            status: 'active',
            individual_monthly_fee: Number(course?.monthly_fee ?? 0),
            organization_id: organization?.id,
          });
          await logAction({
            entity_type: 'enrollment',
            entity_id: selectedCourseId,
            entity_name: course?.name ?? '',
            action: 'enrolled',
            description: `${form.first_name} ${form.last_name} enrolled in "${course?.name ?? ''}" during student creation`,
          });
        }
      }
    }

    setSaving(false);
    if (!updateError) {
      setModalOpen(false);
      fetchStudents();
    }
  };

  const handleDelete = async (s: Student) => {
    if (!confirm('Remove this student? This will also remove their enrollments and payment records.')) return;
    await supabase.from('students').delete().eq('id', s.id);
    await logAction({
      entity_type: 'student',
      entity_id: s.id,
      entity_name: `${s.first_name} ${s.last_name}`,
      action: 'deleted',
      description: `Student ${s.first_name} ${s.last_name} removed`,
    });
    fetchStudents();
  };

  const filtered = students.filter((s) => {
    const matchesSearch =
      !search ||
      `${s.first_name} ${s.last_name}`.toLowerCase().includes(search.toLowerCase()) ||
      s.email?.toLowerCase().includes(search.toLowerCase()) ||
      s.phone?.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'all' || s.status === statusFilter;
    const matchesOffice = officeFilter === 'all' || s.office_id === officeFilter;
    return matchesSearch && matchesStatus && matchesOffice;
  });

  if (detailId) {
    return (
      <StudentDetail
        studentId={detailId}
        onBack={() => { setDetailId(null); fetchStudents(); }}
        onEdit={(s) => openEdit(s)}
      />
    );
  }

  return (
    <div>
      <PageHeader
        title="Students"
        subtitle="Manage student profiles and contact information."
        action={
          <Button onClick={openAdd}>
            <UserPlus size={18} /> Add Student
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
            placeholder="Search by name, email, or phone..."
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
          <option value="graduated">Graduated</option>
        </select>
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

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <Spinner />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Users size={32} />}
            title="No students yet"
            description="Add your first student to start managing enrollments."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-6 py-3">Name</th>
                  <th className="px-6 py-3">Contact</th>
                  <th className="px-6 py-3">Subjects</th>
                  <th className="px-6 py-3">Office</th>
                  <th className="px-6 py-3">Status</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((s) => (
                  <tr key={s.id} className="cursor-pointer transition hover:bg-slate-50/50" onClick={() => setDetailId(s.id)}>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-sky-100 text-sm font-semibold text-sky-700">
                          {s.first_name[0]}
                          {s.last_name[0]}
                        </div>
                        <div>
                          <p className="font-medium text-slate-900">
                            {s.first_name} {s.last_name}
                          </p>
                          {s.email && <p className="text-xs text-slate-400">{s.email}</p>}
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-600">
                      <p>{s.phone || '—'}</p>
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
                      <span className="inline-flex items-center gap-1.5 rounded-md bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700">{s.office?.name ?? '—'}</span>
                    </td>
                    <td className="px-6 py-4">
                      <Badge status={s.status} />
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => setDetailId(s.id)}
                          className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600"
                          title="View details"
                        >
                          <Eye size={16} />
                        </button>
                        <button
                          onClick={() => openEdit(s)}
                          className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600"
                          title="Edit"
                        >
                          <Pencil size={16} />
                        </button>
                        <button
                          onClick={() => handleDelete(s)}
                          className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600"
                          title="Delete"
                        >
                          <Trash2 size={16} />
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

      {/* Add/Edit Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Student' : 'Add Student'} size="lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input label="First Name *" required value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} />
            <Input label="Last Name *" required value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} />
            <Input label="Email" type="email" value={form.email ?? ''} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <Input label="Phone" value={form.phone ?? ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            <Input label="Date of Birth" type="date" value={form.date_of_birth ?? ''} onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })} />
            <Select label="Gender" value={form.gender ?? ''} onChange={(e) => setForm({ ...form, gender: (e.target.value || null) as Gender })}>
              <option value="">Not specified</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="other">Other</option>
            </Select>
            <Input label="Guardian Name" value={form.guardian_name ?? ''} onChange={(e) => setForm({ ...form, guardian_name: e.target.value })} />
            <Input label="Guardian Phone" value={form.guardian_phone ?? ''} onChange={(e) => setForm({ ...form, guardian_phone: e.target.value })} />
            <Select label="Status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as StudentStatus })}>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="graduated">Graduated</option>
            </Select>
            <Select label="Office" value={form.office_id ?? ''} onChange={(e) => setForm({ ...form, office_id: e.target.value || null })}>
              <option value="">No office</option>
              {offices.map((o) => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </Select>
          </div>
          {!editing && courses.length > 0 && (
            <Select label="Assign to Group (optional)" value={selectedCourseId} onChange={(e) => handleCourseSelect(e.target.value)}>
              <option value="">No group — enroll later</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>{c.name}{c.subject ? ` (${c.subject})` : ''}</option>
              ))}
            </Select>
          )}
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">Subjects</label>
            <p className="mb-2 text-xs text-slate-500">Select all subjects this student is studying. Selecting a group automatically adds that group's subject here.</p>
            <div className="flex flex-wrap gap-2">
              {(settings?.subjects ?? []).map((s) => {
                const selected = form.subjects.includes(s);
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
                <p className="text-sm text-slate-400">No subjects configured. Add them in Settings → Subjects.</p>
              )}
            </div>
          </div>
          <Input label="Address" value={form.address ?? ''} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          <Textarea label="Notes" rows={3} value={form.notes ?? ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Student'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
