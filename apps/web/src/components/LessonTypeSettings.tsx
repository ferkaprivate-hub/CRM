import { useState, type FormEvent } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import type { CentreLessonTypeDto } from '@edu/contracts';
import { lessonTypesApi } from '@/api/lessonTypes';
import { ApiError } from '@/api/http';
import { Button, Modal, Spinner } from '@/components/ui';
import { useI18n } from '@/i18n';
import { ask, notify } from '@/lib/feedback';
import { centreLessonTypeLabel } from '@/lib/lessonTypes';
import { phoneCardLabels } from '@/lib/phoneCards';
import { useRefresh } from '@/queries/hooks';
import { qk } from '@/queries/keys';
import { useCentreLessonTypes } from '@/queries/lessonTypes';

/** A new name shows on past lessons too, so an open register is read again. */
const LESSON_TYPE_KEYS = [qk.centreLessonTypes, qk.courses.all];

/**
 * Settings → Lesson types, at a course centre: what a teacher can choose while
 * taking attendance. Inside the "change settings" fieldset, like the lists
 * beside it. The default one, Dars, is renamed here and never deleted.
 */
export function LessonTypeSettings() {
  const { t } = useI18n();
  const l = t.lessonTypes;
  const { data: types, isLoading } = useCentreLessonTypes();
  const refresh = useRefresh(LESSON_TYPE_KEYS);

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<CentreLessonTypeDto | null>(null);
  const [name, setName] = useState('');
  // Said once the form has been sent, not while it is being filled in.
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const nameWrong = tried && name.trim() === '';

  const openForm = (type: CentreLessonTypeDto | null) => {
    setEditing(type);
    setName(type ? centreLessonTypeLabel(t, type) : '');
    setTried(false);
    setError(null);
    setOpen(true);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    setError(null);
    const body = { name: name.trim() };
    if (body.name === '') return;
    setSaving(true);
    try {
      if (editing) await lessonTypesApi.rename(editing.id, body);
      else await lessonTypesApi.create(body);
      setOpen(false);
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : l.failed);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (type: CentreLessonTypeDto) => {
    const message = l.confirmDelete(centreLessonTypeLabel(t, type));
    if (!(await ask({ message, detail: l.deleteDetail, action: 'delete' }))) return;
    try {
      await lessonTypesApi.remove(type.id);
    } catch (err) {
      notify.error(err instanceof ApiError ? err.message : l.failed);
    }
    await refresh();
  };

  if (isLoading) return <Spinner />;
  const iconButton = 'rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 max-sm:p-3';

  return (
    // The support chat button would cover the last row's otherwise.
    <div className="space-y-4 lg:pb-20">
      <p className="text-sm text-slate-500">{l.intro}</p>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
          <h3 className="text-base font-semibold text-slate-900">{l.title}</h3>
          <Button type="button" size="sm" onClick={() => openForm(null)}>
            <Plus size={16} /> {l.add}
          </Button>
        </div>
        <table className="w-full phone-cards" style={phoneCardLabels([l.one, t.common.actions])}>
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-500">
              <th className="px-5 py-3 font-medium">{l.one}</th>
              <th className="px-5 py-3 text-right font-medium">{t.common.actions}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {(types ?? []).map((type) => {
              const label = centreLessonTypeLabel(t, type);
              return (
                <tr key={type.id}>
                  <td data-phone="title" className="px-5 py-2.5 font-medium text-slate-900 [overflow-wrap:anywhere]">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="min-w-0">{label}</span>
                      {type.isDefault && (
                        <span className="shrink-0 rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700">{l.isDefault}</span>
                      )}
                    </div>
                    {type.isDefault && <p className="mt-0.5 text-xs font-normal text-slate-500">{l.defaultNote}</p>}
                  </td>
                  <td data-phone="actions" className="px-5 py-2.5">
                    <div className="flex justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => openForm(type)}
                        title={t.common.edit}
                        aria-label={l.editOne(label)}
                        className={`${iconButton} hover:text-sky-600`}
                      >
                        <Pencil size={16} />
                      </button>
                      {!type.isDefault && (
                        <button
                          type="button"
                          onClick={() => void remove(type)}
                          title={t.common.delete}
                          aria-label={l.deleteOne(label)}
                          className={`${iconButton} hover:text-rose-600`}
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? l.edit : l.add} size="sm">
        <form onSubmit={(e) => void submit(e)} noValidate className="space-y-4">
          <div>
            <label htmlFor="lesson-type-name" className="mb-1.5 block text-sm font-medium text-slate-700">
              {l.name} *
            </label>
            <input
              id="lesson-type-name"
              value={name}
              maxLength={100}
              autoFocus
              onChange={(e) => setName(e.target.value)}
              placeholder={l.namePlaceholder}
              aria-required
              aria-invalid={nameWrong}
              aria-describedby={nameWrong ? 'lesson-type-name-error' : editing ? 'lesson-type-name-hint' : undefined}
              className={`w-full rounded-lg border px-3 py-2 text-sm text-slate-900 placeholder-slate-400 transition focus:outline-none focus:ring-1 ${
                nameWrong ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500' : 'border-slate-300 focus:border-sky-500 focus:ring-sky-500'
              }`}
            />
            {nameWrong && <p id="lesson-type-name-error" className="mt-1 text-xs text-rose-600">{l.nameNeeded}</p>}
            {editing && <p id="lesson-type-name-hint" className="mt-1.5 text-xs text-slate-500">{l.renameHint}</p>}
          </div>
          {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>{t.common.cancel}</Button>
            <Button type="submit" disabled={saving}>
              {saving ? t.common.saving : editing ? t.common.saveChanges : l.add}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
