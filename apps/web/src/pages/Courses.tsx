import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { coursesApi } from '@/api/resources';
import { useCourses, useDebtorsBot, useEnrollments, useOffices, useRefresh, useSettings, useTeachers } from '@/queries/hooks';
import { FINANCE_KEYS } from '@/queries/keys';
import { ApiError } from '@/api/http';
import { formatCurrency, formatDate } from '@/lib/format';
import { PageHeader, Button, Modal, Input, Select, Textarea, Badge, EmptyState, Spinner } from '@/components/ui';
import { BookPlus, CalendarDays, Search, Pencil, Trash2, BookOpen, Users, Eye, Send } from 'lucide-react';
import { CourseDetail } from '@/pages/CourseDetail';
import { GroupStateBadge } from '@/components/GroupStateBadge';
import { scheduleSummary, shortDay } from '@/lib/sessions';
import { weekdayLabel } from '@/lib/school';
import type { Course, CourseInsert } from '@/types/database';
import type { Language } from '@edu/contracts';
import { LANGUAGE_OPTIONS } from '@/i18n/language';
import { useI18n } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { useCan } from '@/lib/permissions';
import { ask } from '@/lib/feedback';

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
  officeId: null,
  billingWeekdays: [],
  telegramChatId: '',
  parentsChatId: '',
  reportLanguage: 'uz',
};

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7];

interface CoursesProps {
  initialDetailId?: string | null;
  onDetailConsumed?: () => void;
}

export function Courses({ initialDetailId, onDetailConsumed }: CoursesProps = {}) {
  const can = useCan();
  const { t } = useI18n();
  // No group has an on/off switch or a typed end date. It runs from its start
  // date to the end of its classes' school year at a school, or of its last
  // schedule at a course centre, and its status follows from those dates.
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
  const { data: settings } = useSettings();
  // The debtors bot a centre's group chat is linked through; a school has none.
  const { data: debtorsBot } = useDebtorsBot(!isSchool);
  // A group's monthly fee is the base of every bill on it, so changing one
  // moves debtors and the dashboard as well as this list.
  const refresh = useRefresh(FINANCE_KEYS);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Course | null>(null);
  const [form, setForm] = useState<CourseInsert>(emptyForm);
  // The fee is held as typed. A number field bound to a number cannot be
  // emptied: clearing it turned into 0 at once, and the 0 could not be deleted.
  const [fee, setFee] = useState('');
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
    setFee('');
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
      officeId: c.officeId,
      billingWeekdays: c.billingWeekdays,
      telegramChatId: c.telegramChatId ?? '',
      parentsChatId: c.parentsChatId ?? '',
      reportLanguage: c.reportLanguage ?? 'uz',
    });
    setFee(String(Number(c.monthlyFee)));
    setError(null);
    setModalOpen(true);
  };

  // Under Kunlik a group with no lesson days bills the whole month; it is pointed out.
  const centreDaily = !isSchool && settings?.billingType === 'daily';

  const toggleWeekday = (day: number) => {
    const days = form.billingWeekdays ?? [];
    setForm({
      ...form,
      billingWeekdays: days.includes(day) ? days.filter((d) => d !== day) : [...days, day].sort((a, b) => a - b),
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    // A centre group's lesson days are asked for whatever the centre bills, so a
    // switch to Kunlik later has them to count (the owner's decision).
    if (!isSchool && (form.billingWeekdays ?? []).length === 0) {
      setError(t.groups.billingWeekdaysRequired);
      return;
    }
    // A centre group's status comes from its start date (the owner's decision).
    if (!isSchool && !form.startDate) {
      setError(t.groups.startDateRequired);
      return;
    }
    setSaving(true);
    setError(null);

    // The server sets the end date and the group follows its dates, so neither
    // is sent. Lesson days and the Telegram chats are a centre's alone.
    const { billingWeekdays, telegramChatId, parentsChatId, reportLanguage, ...rest } = form;
    // An edit sends a chat only when it was changed here. The server saves a new
    // id itself when a chat becomes a supergroup, and a form opened before that
    // would put the old one back and have the day's list or table sent again.
    const debtorsChat = telegramChatId?.trim() || null;
    const parentsChat = parentsChatId?.trim() || null;
    const payload = {
      ...rest,
      ...(isSchool
        ? {}
        : {
            billingWeekdays,
            ...(editing && debtorsChat === editing.telegramChatId ? {} : { telegramChatId: debtorsChat }),
            ...(editing && parentsChat === editing.parentsChatId ? {} : { parentsChatId: parentsChat }),
            reportLanguage: reportLanguage ?? 'uz',
          }),
      monthlyFee: Number(fee),
      startDate: form.startDate || null,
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
    if (!(await ask({ message: t.groups.confirmDelete, action: 'delete' }))) return;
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
        <Input label={`${t.groups.monthlyFeeCurrency} *`} type="number" inputMode="numeric" step="1" min={0} required value={fee} onChange={(e) => setFee(e.target.value)} />
        <Select label={t.common.office} value={form.officeId ?? ''} onChange={(e) => setForm({ ...form, officeId: e.target.value || null })}>
          <option value="">{t.common.noOffice}</option>
          {offices.map((o) => (
            <option key={o.id} value={o.id}>{o.name}</option>
          ))}
        </Select>
        <Input
          label={isSchool ? t.groups.startDate : `${t.groups.startDate} *`}
          type="date"
          required={!isSchool}
          value={form.startDate ?? ''}
          onChange={(e) => setForm({ ...form, startDate: e.target.value })}
        />
      </div>
      <p className="text-xs text-slate-500">
        {isSchool
          ? editing?.endDate
            ? t.groups.schoolEndsOn(formatDate(editing.endDate))
            : t.groups.schoolEndHint
          : editing?.endDate
            ? t.groups.centreEndsOn(formatDate(editing.endDate))
            : t.groups.centreEndHint}
      </p>

      {/* A course centre's lesson days, for money only. Oylik or Kunlik is the
          centre's, in Settings → Funksiyalar; a school's groups are always monthly. */}
      {!isSchool && (
        <div className="space-y-3 rounded-xl border border-slate-200 p-4">
          <div>
            <p className="mb-1.5 text-sm font-medium text-slate-700">{t.groups.billingWeekdays} *</p>
            <div role="group" aria-label={t.groups.billingWeekdays} className="grid grid-cols-7 gap-1.5">
              {WEEKDAYS.map((day) => {
                const on = (form.billingWeekdays ?? []).includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    title={weekdayLabel(t, day)}
                    aria-label={weekdayLabel(t, day)}
                    aria-pressed={on}
                    onClick={() => toggleWeekday(day)}
                    className={`rounded-lg border py-2 text-sm font-medium transition ${
                      on ? 'border-sky-600 bg-sky-600 text-white' : 'border-slate-300 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {shortDay(t, day)}
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-xs text-slate-500">{t.groups.billingWeekdaysHint}</p>
          </div>

          <div>
            <Input
              label={t.groups.telegramChatId}
              inputMode="numeric"
              placeholder="-1001234567890"
              value={form.telegramChatId ?? ''}
              onChange={(e) => setForm({ ...form, telegramChatId: e.target.value })}
            />
            <p className="mt-1 text-xs text-slate-500">{t.groups.telegramChatIdHint(debtorsBot?.time ?? '10:00')}</p>
            {debtorsBot && (
              <a
                href={`https://t.me/${debtorsBot.username}`}
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-flex items-center gap-2 rounded-lg bg-sky-600 px-3 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-sky-700"
              >
                <Send size={15} /> {t.groups.startBot} — @{debtorsBot.username}
              </a>
            )}
          </div>

          {/* The parents' chat for the 21:00 attendance table (the owner's decisions of 2026-12-12). */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto]">
            <Input
              label={t.groups.parentsChatId}
              inputMode="numeric"
              placeholder="-1001234567890"
              value={form.parentsChatId ?? ''}
              onChange={(e) => setForm({ ...form, parentsChatId: e.target.value })}
            />
            <Select
              label={t.groups.reportLanguage}
              value={form.reportLanguage ?? 'uz'}
              onChange={(e) => setForm({ ...form, reportLanguage: e.target.value as Language })}
            >
              {LANGUAGE_OPTIONS.map((option) => (
                <option key={option.code} value={option.code}>{option.label}</option>
              ))}
            </Select>
            <p className="text-xs text-slate-500 sm:col-span-2">{t.groups.parentsChatIdHint}</p>
            {/* Only when it is not the bot linked above: the tables may come from a bot of their own. */}
            {debtorsBot?.attendanceUsername && debtorsBot.attendanceUsername !== debtorsBot.username && (
              <a
                href={`https://t.me/${debtorsBot.attendanceUsername}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 justify-self-start rounded-lg bg-sky-600 px-3 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-sky-700 sm:col-span-2"
              >
                <Send size={15} /> {t.groups.startBot} — @{debtorsBot.attendanceUsername}
              </a>
            )}
          </div>
        </div>
      )}

      {/* Only shown when there is one: a line the conversion could not read. */}
      {form.schedule ? (
        <div>
          <Input
            label={t.groups.oldSchedule}
            value={form.schedule}
            onChange={(e) => setForm({ ...form, schedule: e.target.value })}
          />
          <p className="mt-1 text-xs text-slate-500">{isSchool ? t.groups.oldScheduleHintSchool : t.groups.oldScheduleHint}</p>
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
          className="max-w-[16rem] truncate rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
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
                  <GroupStateBadge course={c} />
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
                    <p className="text-lg font-bold text-slate-900">
                      {formatCurrency(Number(c.monthlyFee))}<span className="text-xs font-normal text-slate-400">{t.common.perMonth}</span>
                      {centreDaily && c.billingWeekdays.length === 0 && (
                        <span
                          title={t.groups.noLessonDaysHint}
                          className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 align-middle text-xs font-medium text-amber-700"
                        >
                          {t.groups.noLessonDays}
                        </span>
                      )}
                    </p>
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
