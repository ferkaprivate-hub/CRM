import { useState, type FormEvent } from 'react';
import { CalendarRange, Lock, LockOpen, Pencil, Plus, Trash2 } from 'lucide-react';
import type { AcademicYearDto, GradingPeriodDto, PeriodType } from '@edu/contracts';
import { schoolApi } from '@/api/school';
import { ApiError } from '@/api/http';
import { Badge, Button, EmptyState, Input, Modal, Select, Spinner } from '@/components/ui';
import { useI18n } from '@/i18n';
import { formatDate } from '@/lib/format';
import { periodLabel } from '@/lib/school';
import { useAcademicYears } from '@/queries/school';
import { useRefresh } from '@/queries/hooks';
import { SCHOOL_GROUP_KEYS } from '@/queries/keys';
import { ask, notify } from '@/lib/feedback';
import { phoneCardLabels } from '@/lib/phoneCards';

const emptyForm = { name: '', startDate: '', endDate: '', periodType: 'quarter' as PeriodType, status: 'planned' as const };

/**
 * Academic years and their grading periods (Settings → Academic years).
 *
 * The periods are generated from the year's dates and then adjusted by hand —
 * real school holidays never split a year into equal parts. Locking a period
 * freezes its grades for everyone until an administrator unlocks it.
 */
export function SchoolYearsSettings() {
  const { t } = useI18n();
  const { data: years, isLoading } = useAcademicYears();
  // A year's end is where its groups' billing stops.
  const refresh = useRefresh(SCHOOL_GROUP_KEYS);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AcademicYearDto | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openAdd = () => {
    setEditing(null);
    setForm(emptyForm);
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (y: AcademicYearDto) => {
    setEditing(y);
    setForm({ name: y.name, startDate: y.startDate, endDate: y.endDate, periodType: y.periodType, status: y.status as 'planned' });
    setError(null);
    setModalOpen(true);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (editing) {
        await schoolApi.updateYear(editing.id, {
          name: form.name,
          startDate: form.startDate,
          endDate: form.endDate,
          status: form.status,
        });
      } else {
        await schoolApi.createYear(form);
      }
      setModalOpen(false);
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.school.years.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (y: AcademicYearDto) => {
    if (!(await ask({ message: t.school.years.confirmDelete(y.name), action: 'delete' }))) return;
    try {
      await schoolApi.removeYear(y.id);
      await refresh();
    } catch (err) {
      notify.error(err instanceof ApiError ? err.message : t.school.years.saveFailed);
    }
  };

  const savePeriod = async (period: GradingPeriodDto, patch: { startDate?: string; endDate?: string; locked?: boolean }) => {
    try {
      await schoolApi.updatePeriod(period.id, patch);
      await refresh();
    } catch (err) {
      notify.error(err instanceof ApiError ? err.message : t.school.years.saveFailed);
    }
  };

  if (isLoading) return <Spinner />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-slate-500">{t.school.years.body}</p>
        <Button size="sm" onClick={openAdd}>
          <Plus size={16} /> {t.school.years.add}
        </Button>
      </div>

      {(years ?? []).length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <EmptyState icon={<CalendarRange size={32} />} title={t.school.years.empty} description={t.school.common.noYearsBody} />
        </div>
      ) : (
        <div className="space-y-4">
          {(years ?? []).map((y) => (
            <div key={y.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-semibold text-slate-900">{y.name}</h3>
                    <Badge status={y.status === 'active' ? 'active' : y.status === 'closed' ? 'closed' : 'pending'} label={
                      y.status === 'active' ? t.status.active : y.status === 'closed' ? t.status.closed : t.status.pending
                    } />
                  </div>
                  <p className="mt-1 text-sm text-slate-500">
                    {formatDate(y.startDate)} — {formatDate(y.endDate)} ·{' '}
                    {y.periodType === 'quarter' ? t.school.years.quarter : t.school.years.semester}
                  </p>
                </div>
                <div className="flex gap-1">
                  <button onClick={() => openEdit(y)} title={t.common.edit} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600">
                    <Pencil size={16} />
                  </button>
                  <button onClick={() => remove(y)} title={t.common.delete} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600">
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>

              <div className="mt-4 overflow-x-auto rounded-xl border border-slate-100">
                <table className="w-full phone-cards" style={phoneCardLabels([t.school.years.periods, t.school.years.start, t.school.years.end, t.common.actions])}>
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <th className="px-4 py-2.5">{t.school.years.periods}</th>
                      <th className="px-4 py-2.5">{t.school.years.start}</th>
                      <th className="px-4 py-2.5">{t.school.years.end}</th>
                      <th className="px-4 py-2.5 text-right">{t.common.actions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {y.periods.map((p) => (
                      <tr key={p.id}>
                        <td data-phone="title" className="px-4 py-2.5 text-sm font-medium text-slate-800">
                          {periodLabel(t, p)}
                          {p.locked && <span className="ml-2 text-xs text-slate-400">{t.school.years.lockedNote}</span>}
                        </td>
                        <td className="px-4 py-2">
                          <input
                            type="date"
                            value={p.startDate}
                            onChange={(e) => savePeriod(p, { startDate: e.target.value })}
                            className="rounded-lg border border-slate-300 px-2 py-1 text-sm text-slate-900"
                          />
                        </td>
                        <td className="px-4 py-2">
                          <input
                            type="date"
                            value={p.endDate}
                            onChange={(e) => savePeriod(p, { endDate: e.target.value })}
                            className="rounded-lg border border-slate-300 px-2 py-1 text-sm text-slate-900"
                          />
                        </td>
                        <td data-phone="actions" className="px-4 py-2 text-right">
                          <Button size="sm" variant="secondary" onClick={() => savePeriod(p, { locked: !p.locked })}>
                            {p.locked ? <LockOpen size={14} /> : <Lock size={14} />}
                            {p.locked ? t.school.years.unlock : t.school.years.lock}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? t.school.years.edit : t.school.years.add} size="sm">
        <form onSubmit={submit} className="space-y-4">
          <Input
            label={`${t.school.years.name} *`}
            required
            value={form.name}
            placeholder={t.school.years.namePlaceholder}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          <div className="grid grid-cols-2 gap-4">
            <Input
              label={`${t.school.years.start} *`}
              type="date"
              required
              value={form.startDate}
              onChange={(e) => setForm({ ...form, startDate: e.target.value })}
            />
            <Input
              label={`${t.school.years.end} *`}
              type="date"
              required
              value={form.endDate}
              onChange={(e) => setForm({ ...form, endDate: e.target.value })}
            />
          </div>
          {!editing && (
            <div>
              <Select
                label={t.school.years.periodType}
                value={form.periodType}
                onChange={(e) => setForm({ ...form, periodType: e.target.value as PeriodType })}
              >
                <option value="quarter">{t.school.years.quarter}</option>
                <option value="semester">{t.school.years.semester}</option>
              </Select>
              <p className="mt-1 text-xs text-slate-400">{t.school.years.periodTypeFixed}</p>
            </div>
          )}
          <Select
            label={t.school.years.status}
            value={form.status}
            onChange={(e) => setForm({ ...form, status: e.target.value as 'planned' })}
          >
            <option value="planned">{t.status.pending}</option>
            <option value="active">{t.status.active}</option>
            <option value="closed">{t.status.closed}</option>
          </Select>
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? t.common.saving : editing ? t.common.saveChanges : t.school.years.add}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
