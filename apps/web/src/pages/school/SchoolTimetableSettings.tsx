import { useState, type FormEvent } from 'react';
import { Clock, Plus, Trash2 } from 'lucide-react';
import { WEEKDAYS, type Weekday } from '@edu/contracts';
import { schoolApi } from '@/api/school';
import { ApiError } from '@/api/http';
import { Button, EmptyState, Input, Spinner } from '@/components/ui';
import { useI18n } from '@/i18n';
import { weekdayLabel } from '@/lib/school';
import { useSchoolSettings, useTimeSlots } from '@/queries/school';
import { useRefresh } from '@/queries/hooks';
import { SCHOOL_KEYS } from '@/queries/keys';
import { ask, notify } from '@/lib/feedback';

/**
 * Lesson times and working days (Settings → Lesson times).
 *
 * Nothing about the school day is hard-coded: every timetable is built from
 * these rows, and different schools run different days and hours.
 */
export function SchoolTimetableSettings() {
  const { t } = useI18n();
  const { data: slots, isLoading } = useTimeSlots();
  const { data: settings } = useSchoolSettings();
  const refresh = useRefresh(SCHOOL_KEYS);

  const nextNumber = (slots?.length ?? 0) + 1;
  const [form, setForm] = useState({ lessonNumber: nextNumber, startTime: '08:00', endTime: '08:45' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await schoolApi.createSlot({ ...form, lessonNumber: Number(form.lessonNumber) });
      setForm({ lessonNumber: Number(form.lessonNumber) + 1, startTime: form.endTime, endTime: form.endTime });
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.school.timetableSetup.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  const removeSlot = async (id: string) => {
    if (!(await ask({ message: t.school.timetableSetup.confirmDelete, action: 'delete' }))) return;
    try {
      await schoolApi.removeSlot(id);
      await refresh();
    } catch (err) {
      notify.error(err instanceof ApiError ? err.message : t.school.timetableSetup.saveFailed);
    }
  };

  const toggleDay = async (day: Weekday) => {
    const current = settings?.workingDays ?? [];
    const next = current.includes(day) ? current.filter((d) => d !== day) : [...current, day].sort((a, b) => a - b);
    if (next.length === 0) return;
    try {
      await schoolApi.updateSettings({ workingDays: next });
      await refresh();
    } catch (err) {
      notify.error(err instanceof ApiError ? err.message : t.school.timetableSetup.saveFailed);
    }
  };

  if (isLoading) return <Spinner />;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2 text-slate-700">
          <Clock size={20} className="text-sky-600" />
          <h3 className="text-base font-semibold">{t.school.timetableSetup.title}</h3>
        </div>
        <p className="mt-1 text-sm text-slate-500">{t.school.timetableSetup.body}</p>

        {(slots ?? []).length === 0 ? (
          <EmptyState icon={<Clock size={28} />} title={t.school.timetableSetup.empty} description={t.school.timetableSetup.body} />
        ) : (
          <div className="mt-4 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-100">
            {(slots ?? []).map((s) => (
              <div key={s.id} className="flex items-center justify-between px-4 py-2.5">
                <span className="text-sm text-slate-700">
                  <span className="font-medium">
                    {t.school.timetableSetup.lessonNumber} {s.lessonNumber}
                  </span>
                  <span className="ml-3 text-slate-500">
                    {s.startTime} – {s.endTime}
                  </span>
                </span>
                <button
                  onClick={() => removeSlot(s.id)}
                  title={t.common.delete}
                  className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={add} className="mt-4 flex flex-wrap items-end gap-2">
          <div className="w-24">
            <Input
              label={t.school.timetableSetup.lessonNumber}
              type="number"
              min={1}
              max={20}
              value={form.lessonNumber}
              onChange={(e) => setForm({ ...form, lessonNumber: Number(e.target.value) })}
            />
          </div>
          <div className="w-32">
            <Input
              label={t.school.timetableSetup.start}
              type="time"
              value={form.startTime}
              onChange={(e) => setForm({ ...form, startTime: e.target.value })}
            />
          </div>
          <div className="w-32">
            <Input
              label={t.school.timetableSetup.end}
              type="time"
              value={form.endTime}
              onChange={(e) => setForm({ ...form, endTime: e.target.value })}
            />
          </div>
          <Button type="submit" disabled={saving}>
            <Plus size={16} /> {t.school.timetableSetup.add}
          </Button>
        </form>
        {error && <p className="mt-2 text-sm text-rose-600">{error}</p>}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="text-base font-semibold text-slate-700">{t.school.timetableSetup.workingDays}</h3>
        <p className="mt-1 text-sm text-slate-500">{t.school.timetableSetup.workingDaysBody}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {WEEKDAYS.map((day) => {
            const on = (settings?.workingDays ?? []).includes(day);
            return (
              <button
                key={day}
                type="button"
                onClick={() => toggleDay(day)}
                className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition ${
                  on ? 'border-sky-300 bg-sky-50 text-sky-700' : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300'
                }`}
              >
                {weekdayLabel(t, day)}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
