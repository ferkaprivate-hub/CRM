import { useEffect, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { enrollmentsApi, studentsApi } from '@/api/resources';
import { useCourses, useOffices, useSettings, useStudents } from '@/queries/hooks';
import { qk } from '@/queries/keys';
import { ApiError } from '@/api/http';
import { PageHeader, Button, Modal, Input, Select, Textarea, Badge, EmptyState, Spinner } from '@/components/ui';
import { UserPlus, Search, Pencil, Trash2, Users, Eye, X } from 'lucide-react';
import { StudentDetail } from '@/pages/StudentDetail';
import type { Student, StudentInsert, StudentStatus, Gender } from '@/types/database';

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
  const client = useQueryClient();
  const { data: studentData, isLoading: loading } = useStudents({ pageSize: 100 });
  const students = studentData?.items ?? [];
  const { data: officeData } = useOffices({ pageSize: 100 });
  const offices = officeData?.items ?? [];
  const { data: courseData } = useCourses({ pageSize: 100 });
  const courses = courseData?.items ?? [];
  const { data: settings } = useSettings();
  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: qk.students.all }),
      client.invalidateQueries({ queryKey: qk.enrollments.all }),
    ]);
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
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [officeFilter, setOfficeFilter] = useState<string>('all');






  const openAdd = () => {
    setEditing(null);
    setForm(emptyForm);
    setSelectedCourseId('');
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (s: Student) => {
    setEditing(s);
    setForm({ ...s, dateOfBirth: s.dateOfBirth ?? '', subjects: s.subjects ?? [] });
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
            enrollmentDate: new Date().toISOString().slice(0, 10),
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
      setError(err instanceof ApiError ? err.message : 'Could not save the student.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (s: Student) => {
    if (!confirm('Remove this student? This will also remove their enrollments and payment records.')) return;
    await studentsApi.remove(s.id);
    await refresh();
  };

  const filtered = students.filter((s) => {
    const matchesSearch =
      !search ||
      `${s.firstName} ${s.lastName}`.toLowerCase().includes(search.toLowerCase()) ||
      s.email?.toLowerCase().includes(search.toLowerCase()) ||
      s.phone?.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'all' || s.status === statusFilter;
    const matchesOffice = officeFilter === 'all' || s.officeId === officeFilter;
    return matchesSearch && matchesStatus && matchesOffice;
  });

  if (detailId) {
    return (
      <StudentDetail
        studentId={detailId}
        onBack={() => { setDetailId(null); void refresh(); }}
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
                      <span className="inline-flex items-center gap-1.5 rounded-md bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700">{s.officeName ?? '—'}</span>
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
            <Input label="First Name *" required value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
            <Input label="Last Name *" required value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
            <Input label="Email" type="email" value={form.email ?? ''} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <Input label="Phone" value={form.phone ?? ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            <Input label="Date of Birth" type="date" value={form.dateOfBirth ?? ''} onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })} />
            <Select label="Gender" value={form.gender ?? ''} onChange={(e) => setForm({ ...form, gender: (e.target.value || null) as Gender })}>
              <option value="">Not specified</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="other">Other</option>
            </Select>
            <Input label="Guardian Name" value={form.guardianName ?? ''} onChange={(e) => setForm({ ...form, guardianName: e.target.value })} />
            <Input label="Guardian Phone" value={form.guardianPhone ?? ''} onChange={(e) => setForm({ ...form, guardianPhone: e.target.value })} />
            <Select label="Status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as StudentStatus })}>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="graduated">Graduated</option>
            </Select>
            <Select label="Office" value={form.officeId ?? ''} onChange={(e) => setForm({ ...form, officeId: e.target.value || null })}>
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
