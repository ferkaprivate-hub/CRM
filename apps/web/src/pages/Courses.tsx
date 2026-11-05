import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { CourseSessionInput } from '@edu/contracts';
import { coursesApi } from '@/api/resources';
import { useCourses, useEnrollments, useOffices, useRefresh, useRooms, useSettings, useTeachers } from '@/queries/hooks';
import { FINANCE_KEYS } from '@/queries/keys';
import { ApiError } from '@/api/http';
import { formatCurrency } from '@/lib/format';
import { PageHeader, Button, Modal, Input, Select, Textarea, Badge, EmptyState, Spinner } from '@/components/ui';
import { BookPlus, CalendarDays, Search, Pencil, Trash2, BookOpen, Users, Eye } from 'lucide-react';
import { CourseDetail } from '@/pages/CourseDetail';
import { CourseSessionsEditor } from '@/components/CourseSessionsEditor';
import { scheduleSummary } from '@/lib/sessions';
import type { Course, CourseInsert } from '@/types/database';
import { useI18n } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { useCan } from '@/lib/permissions';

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
  const can = useCan();
  const { t } = useI18n();
  // A private school keeps a group's week on the group. A centre uses schedules.
  const { organization } = useAuth();
  const isSchool = organization?.type === 'private_school';
  const { data: courseData, isLoading: loading } = useCourses({ pageSize: 100 });
  const courses = courseData?.items ?? [];
  const { data: enrollmentData } = useEnrollments({ pageSize: 100 });
  const enrollments = enrollmentData?.items ?? [];
  const { data: officeData } = useOffices({ pageSize: 100 });
  const offices = officeData?.items ?? [];
  const { data: teacherData } = useTeachers({ pageSize: 100 });
  const teachers = teacherData?.items ?? [];
  const { data: roomData } = useRooms({ pageSize: 100 });
  const rooms = roomData?.items ?? [];
  const { data: settings } = useSettings();
  // A group's monthly fee is the base of every bill on it, so changing one
  // moves debtors and the dashboard as well as this list.
  const refresh = useRefresh(FINANCE_KEYS);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Course | null>(null);
  const [form, setForm] = useState<CourseInsert>(emptyForm);
  // The schedule is edited beside the form rather than inside it: it is a list,
  // and `setForm({ ...form, sessions })` on every keystroke of every row reads
  // far worse than one piece of state that owns the rows.
  const [sessions, setSessions] = useState<CourseSessionInput[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [officeFilter, setOfficeFilter] = useState<string>('all');
  const navigate = useNavigate();
  const { id: routeId } = useParams<{ id: string }>();

  useEffect(() => {
    if (routeId) setDetailId(routeId);
  }, [routeId]);

  useEffect(() => {
    if (initialDetailId) {
      setDetailId(initialDetailId);
      onDetailConsumed?.();
    }
  }, [initialDetailId]);


  const openAdd = () => {
    setEditing(null);
    setForm(emptyForm);
    setSessions([]);
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (c: Course) => {
    setEditing(c);
    // Field by field, not `{ ...c }` — see the note in Students.tsx. The row
    // carries id, teacherName, officeName and createdAt, which the API rejects.
    setForm({
      name: c.name,
      description: c.description ?? '',
      level: c.level,
      subject: c.subject ?? null,
      teacherId: c.teacherId ?? null,
      schedule: c.schedule ?? '',
      capacity: c.capacity,
      monthlyFee: Number(c.monthlyFee),
      startDate: c.startDate ?? '',
      endDate: c.endDate ?? '',
      isActive: c.isActive,
      officeId: c.officeId,
    });
    setSessions(
      c.sessions.map((s) => ({
        dayOfWeek: s.dayOfWeek,
        startTime: s.startTime,
        endTime: s.endTime,
        roomId: s.roomId,
      })),
    );
    setError(null);
    setModalOpen(true);
  };

  /**
   * Moving a group to another branch takes its lessons with it.
   *
   * The rooms already picked are in the old building, so they are cleared
   * rather than left to be saved and refused — the day and time are the part
   * worth keeping.
   */
  const changeOffice = (officeId: string | null) => {
    setForm({ ...form, officeId });
    const kept = new Set(rooms.filter((r) => r.officeId === officeId).map((r) => r.id));
    setSessions((rows) => rows.map((row) => (row.roomId && kept.has(row.roomId) ? row : { ...row, roomId: null })));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);

    const _selectedTeacher = teachers.find((teacher) => teacher.id === form.teacherId);
    const payload = {
      ...form,
      ...(isSchool ? { sessions } : {}),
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
      setError(err instanceof ApiError ? err.message : t.groups.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (c: Course) => {
    if (!confirm(t.groups.confirmDelete)) return;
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

  const editModal = (
  <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? t.groups.editTitle : t.groups.add} size="lg">
    <form onSubmit={handleSubmit} className="space-y-4">
      <Input label={`${t.groups.name} *`} required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      <Textarea label={t.common.description} rows={2} value={form.description ?? ''} onChange={(e) => setForm({ ...form, description: e.target.value })} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Select label={t.common.subject} value={form.subject ?? ''} onChange={(e) => setForm({ ...form, subject: e.target.value || null, teacherId: null })}>
          <option value="">{t.common.notSpecified}</option>
          {settings?.subjects.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </Select>
        <Select label={t.common.teacher} value={form.teacherId ?? ''} onChange={(e) => setForm({ ...form, teacherId: e.target.value || null })}>
          <option value="">{t.groups.noTeacher}</option>
          {teachers
            .filter((teacher) => !form.subject || teacher.subjects.includes(form.subject))
            .map((teacher) => (
              <option key={teacher.id} value={teacher.id}>{teacher.firstName} {teacher.lastName}</option>
            ))}
        </Select>
        <Input label={t.groups.capacity} type="number" min={0} value={form.capacity ?? ''} onChange={(e) => setForm({ ...form, capacity: e.target.value ? parseInt(e.target.value) : null })} />
        <Input label={`${t.groups.monthlyFeeCurrency} *`} type="number" step="1" min={0} required value={form.monthlyFee} onChange={(e) => setForm({ ...form, monthlyFee: parseFloat(e.target.value) || 0 })} />
        <Select label={t.common.office} value={form.officeId ?? ''} onChange={(e) => changeOffice(e.target.value || null)}>
          <option value="">{t.common.noOffice}</option>
          {offices.map((o) => (
            <option key={o.id} value={o.id}>{o.name}</option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
            <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500" />
            {t.groups.isActive}
          </label>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input label={t.groups.startDate} type="date" value={form.startDate ?? ''} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
        <Input label={t.groups.endDate} type="date" value={form.endDate ?? ''} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
      </div>

      {isSchool && <CourseSessionsEditor value={sessions} onChange={setSessions} rooms={rooms} officeId={form.officeId ?? null} />}

      {/* Only shown when there is one: a line the conversion could not read. */}
      {form.schedule ? (
        <div>
          <Input
            label={t.groups.oldSchedule}
            value={form.schedule}
            onChange={(e) => setForm({ ...form, schedule: e.target.value })}
          />
          <p className="mt-1 text-xs text-slate-500">{t.groups.oldScheduleHint}</p>
        </div>
      ) : null}
      {error && <p className="text-sm text-rose-600">{error}</p>}
      <div className="flex justify-end gap-3 pt-2">
        <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>{t.common.cancel}</Button>
        <Button type="submit" disabled={saving}>{saving ? t.common.saving : editing ? t.common.saveChanges : t.groups.add}</Button>
      </div>
    </form>
  </Modal>
  );

  if (detailId) {
    return (
      <>
        <CourseDetail
          courseId={detailId}
          onBack={() => {
            setDetailId(null);
            if (routeId) navigate('/groups');
            void refresh();
          }}
          onEdit={(c) => openEdit(c)}
        />
        {editModal}
      </>
    );
  }

  return (
    <div>
      <PageHeader
        title={t.groups.title}
        subtitle={t.groups.subtitle}
        action={can('groups.create') &&
          <Button onClick={openAdd}>
            <BookPlus size={18} /> {t.groups.add}
          </Button>
        }
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.groups.searchPlaceholder}
            className="w-full rounded-lg border border-slate-300 py-2 pl-10 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
          />
        </div>
        <select
          value={officeFilter}
          onChange={(e) => setOfficeFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
        >
          <option value="all">{t.common.allOffices}</option>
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
            title={t.groups.emptyTitle}
            description={t.groups.emptyBody}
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
                  {!c.isActive && <Badge status="inactive" />}
                </div>

                {c.description && <p className="mt-3 text-sm text-slate-500 line-clamp-2">{c.description}</p>}

                <div className="mt-4 space-y-2 text-sm">
                  {c.teacherName && (
                    <div className="flex items-center gap-2 text-slate-600">
                      <Users size={15} className="text-slate-400" />
                      {c.teacherName}
                    </div>
                  )}
                  {scheduleSummary(t, c.sessions).map((line) => (
                    <div key={line} className="flex items-center gap-2 text-slate-600">
                      <CalendarDays size={15} className="text-slate-400" />
                      {line}
                    </div>
                  ))}
                  {c.schedule && (
                    <div className="flex items-center gap-2 text-slate-500">
                      <BookOpen size={15} className="text-slate-400" />
                      {c.schedule}
                    </div>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4">
                  <div>
                    <p className="text-lg font-bold text-slate-900">{formatCurrency(Number(c.monthlyFee))}<span className="text-xs font-normal text-slate-400">{t.common.perMonth}</span></p>
                    <p className="text-xs text-slate-500">
                      {t.groups.enrolledCount(count, c.capacity)} {full && <span className="text-rose-500">— {t.common.full}</span>}
                    </p>
                  </div>
                  <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
                    <button onClick={() => setDetailId(c.id)} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600" title={t.common.viewDetails}>
                      <Eye size={16} />
                    </button>
                    {can('groups.update') && (
                      <button onClick={() => openEdit(c)} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600" title={t.common.edit}>
                        <Pencil size={16} />
                      </button>
                    )}
                    {can('groups.delete') && (
                      <button onClick={() => handleDelete(c)} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600" title={t.common.delete}>
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {editModal}
    </div>
  );
}
