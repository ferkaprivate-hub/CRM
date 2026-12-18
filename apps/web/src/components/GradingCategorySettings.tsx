import { useState, type FormEvent } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { isCategoryPoints, MAX_CATEGORY_POINTS, PERCENT_LIMIT } from '@edu/core';
import type { GradingCategoryDto } from '@edu/contracts';
import { gradingApi } from '@/api/grading';
import { ApiError } from '@/api/http';
import { Button, Modal, Spinner } from '@/components/ui';
import { useI18n } from '@/i18n';
import { ask, notify } from '@/lib/feedback';
import { useCan } from '@/lib/permissions';
import { phoneCardLabels } from '@/lib/phoneCards';
import { useGradingCategories } from '@/queries/grading';
import { useRefresh } from '@/queries/hooks';
import { qk } from '@/queries/keys';

const FIELD =
  'w-full rounded-lg border px-3 py-2 text-sm text-slate-900 placeholder-slate-400 transition focus:outline-none focus:ring-1 disabled:bg-slate-100 disabled:text-slate-500';
const tone = (wrong: boolean) =>
  wrong ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500' : 'border-slate-300 focus:border-sky-500 focus:ring-sky-500';

/**
 * Settings → Grading categories, at a course centre: what a teacher can grade
 * while taking attendance. Inside the "change settings" fieldset, like the
 * lists beside it. Editing one changes new lessons only.
 */
export function GradingCategorySettings() {
  const { t } = useI18n();
  const g = t.grading.categories;
  const can = useCan();
  const { data: categories, isLoading } = useGradingCategories();
  const refresh = useRefresh([qk.gradingCategories]);

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<GradingCategoryDto | null>(null);
  const [name, setName] = useState('');
  const [points, setPoints] = useState('');
  // Said once the form has been sent, not while it is being filled in.
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const nameWrong = tried && name.trim() === '';
  const pointsWrong = tried && !isCategoryPoints(Number(points || NaN));

  const openForm = (category: GradingCategoryDto | null) => {
    setEditing(category);
    setName(category?.name ?? '');
    setPoints(category ? String(category.maxPoints) : '');
    setTried(false);
    setError(null);
    setOpen(true);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    setError(null);
    const body = { name: name.trim(), maxPoints: Number(points || NaN) };
    if (body.name === '' || !isCategoryPoints(body.maxPoints)) return;
    setSaving(true);
    try {
      if (editing) await gradingApi.update(editing.id, body);
      else await gradingApi.create(body);
      setOpen(false);
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : g.failed);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (category: GradingCategoryDto) => {
    if (!(await ask({ message: g.confirmDelete(category.name), detail: g.deleteDetail, action: 'delete' }))) return;
    try {
      await gradingApi.remove(category.id);
    } catch (err) {
      notify.error(err instanceof ApiError ? err.message : g.failed);
    }
    await refresh();
  };

  if (isLoading) return <Spinner />;
  const list = categories ?? [];
  const iconButton = 'rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 max-sm:p-3';

  return (
    // The support chat button would cover the last row's otherwise.
    <div className="space-y-4 lg:pb-20">
      <p className="text-sm text-slate-500">{g.intro}</p>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
          <h3 className="text-base font-semibold text-slate-900">{t.settings.tabs.gradingCategories}</h3>
          <Button type="button" size="sm" onClick={() => openForm(null)}>
            <Plus size={16} /> {g.add}
          </Button>
        </div>
        {list.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-slate-500">{can('settings.update') ? g.none : g.noneViewOnly}</p>
        ) : (
          <table className="w-full phone-cards" style={phoneCardLabels([g.category, g.maxPoints, g.maxPercent, t.common.actions])}>
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-500">
                <th className="w-2/5 px-5 py-3 font-medium">{g.category}</th>
                <th className="px-5 py-3 font-medium">{g.maxPoints}</th>
                <th className="px-5 py-3 font-medium">{g.maxPercent}</th>
                <th className="px-5 py-3 text-right font-medium">{t.common.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {list.map((category) => (
                <tr key={category.id}>
                  <td data-phone="title" className="px-5 py-2.5 font-medium text-slate-900 [overflow-wrap:anywhere]">
                    <p>{category.name}</p>
                  </td>
                  <td className="px-5 py-2.5 font-semibold text-slate-900">
                    <span>{category.maxPoints}</span>
                  </td>
                  <td className="px-5 py-2.5 text-slate-500">
                    <span>{PERCENT_LIMIT}%</span>
                  </td>
                  <td data-phone="actions" className="px-5 py-2.5">
                    <div className="flex justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => openForm(category)}
                        title={t.common.edit}
                        aria-label={g.editOne(category.name)}
                        className={`${iconButton} hover:text-sky-600`}
                      >
                        <Pencil size={16} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void remove(category)}
                        title={t.common.delete}
                        aria-label={g.deleteOne(category.name)}
                        className={`${iconButton} hover:text-rose-600`}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? g.edit : g.add} size="sm">
        <form onSubmit={(e) => void submit(e)} noValidate className="space-y-4">
          <div>
            <label htmlFor="grading-name" className="mb-1.5 block text-sm font-medium text-slate-700">
              {g.name} *
            </label>
            <input
              id="grading-name"
              value={name}
              maxLength={100}
              autoFocus
              onChange={(e) => setName(e.target.value)}
              placeholder={g.namePlaceholder}
              aria-required
              aria-invalid={nameWrong}
              aria-describedby={nameWrong ? 'grading-name-error' : undefined}
              className={`${FIELD} ${tone(nameWrong)}`}
            />
            {nameWrong && <p id="grading-name-error" className="mt-1 text-xs text-rose-600">{g.nameNeeded}</p>}
          </div>
          <div className="grid grid-cols-2 items-end gap-3">
            <div>
              <label htmlFor="grading-points" className="mb-1.5 block text-sm font-medium text-slate-700">
                {g.maxPoints} *
              </label>
              <input
                id="grading-points"
                value={points}
                inputMode="numeric"
                autoComplete="off"
                onChange={(e) => {
                  if (/^\d*$/.test(e.target.value) && e.target.value.length <= String(MAX_CATEGORY_POINTS).length) setPoints(e.target.value);
                }}
                placeholder="20"
                aria-required
                aria-invalid={pointsWrong}
                aria-describedby={pointsWrong ? 'grading-points-error' : 'grading-points-hint'}
                className={`${FIELD} ${tone(pointsWrong)}`}
              />
            </div>
            <div>
              <label htmlFor="grading-percent" className="mb-1.5 block text-sm font-medium text-slate-700">
                {g.maxPercent}
              </label>
              <input id="grading-percent" value={`${PERCENT_LIMIT}%`} disabled readOnly className={`${FIELD} ${tone(false)}`} />
            </div>
          </div>
          {pointsWrong && <p id="grading-points-error" className="!mt-1 text-xs text-rose-600">{g.pointsNeeded}</p>}
          <p id="grading-points-hint" className="text-xs text-slate-500">{g.hint}</p>
          {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>{t.common.cancel}</Button>
            <Button type="submit" disabled={saving}>
              {saving ? t.common.saving : editing ? t.common.saveChanges : g.add}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
