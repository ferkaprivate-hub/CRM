import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Pencil, Plus, Tag, Trash2 } from 'lucide-react';
import type { LessonTypeDto } from '@edu/contracts';
import { schoolApi } from '@/api/school';
import { ApiError } from '@/api/http';
import { Button, EmptyState, Input, Modal, Spinner } from '@/components/ui';
import { useI18n } from '@/i18n';
import { lessonTypeLabel } from '@/lib/school';
import { useLessonTypes } from '@/queries/school';
import { useRefresh } from '@/queries/hooks';
import { SCHOOL_KEYS } from '@/queries/keys';
import { ask, notify } from '@/lib/feedback';

/**
 * The kinds of lesson this school runs.
 *
 * Six exist from the start and carry a code, so they appear in whichever
 * language the reader uses; a school's own additions are data and show exactly
 * as typed. A built-in can be renamed or hidden but never deleted — marks
 * already given still name it.
 */
export function SchoolLessonTypes() {
  const { t } = useI18n();
  const refresh = useRefresh(SCHOOL_KEYS);
  const { data: types, isLoading } = useLessonTypes(true);

  const [modal, setModal] = useState<LessonTypeDto | 'new' | null>(null);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openModal = (type: LessonTypeDto | 'new') => {
    setName(type === 'new' ? '' : type.name);
    setError(null);
    setModal(type);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (modal === 'new') await schoolApi.createLessonType({ name });
      else if (modal) await schoolApi.updateLessonType(modal.id, { name });
      setModal(null);
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.school.lessonTypeSettings.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (type: LessonTypeDto) => {
    await schoolApi.updateLessonType(type.id, { archived: !type.archived });
    await refresh();
  };

  const remove = async (type: LessonTypeDto) => {
    if (!(await ask({ message: t.school.lessonTypeSettings.confirmDelete(lessonTypeLabel(t, refOf(type))), action: 'delete' }))) return;
    try {
      await schoolApi.removeLessonType(type.id);
      await refresh();
    } catch (err) {
      notify.error(err instanceof ApiError ? err.message : t.school.lessonTypeSettings.saveFailed);
    }
  };

  if (isLoading) return <Spinner />;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
        <div>
          <h2 className="font-semibold text-slate-900">{t.school.lessonTypeSettings.title}</h2>
          <p className="mt-0.5 max-w-2xl text-sm text-slate-500">{t.school.lessonTypeSettings.body}</p>
        </div>
        <Button onClick={() => openModal('new')}>
          <Plus size={16} /> {t.school.lessonTypeSettings.add}
        </Button>
      </div>

      {(types ?? []).length === 0 ? (
        <EmptyState icon={<Tag size={32} />} title={t.school.lessonTypeSettings.empty} description={t.school.lessonTypeSettings.body} />
      ) : (
        <div className="divide-y divide-slate-100">
          {(types ?? []).map((type) => (
            <div key={type.id} className="flex flex-wrap items-center gap-3 px-6 py-3">
              <div className="min-w-0 flex-1">
                <p className={`font-medium ${type.archived ? 'text-slate-400 line-through' : 'text-slate-900'}`}>
                  {lessonTypeLabel(t, refOf(type))}
                </p>
                <p className="text-xs text-slate-400">
                  {type.code ? t.school.lessonTypeSettings.builtin : ''}
                  {type.archived ? `${type.code ? ' · ' : ''}${t.school.lessonTypeSettings.hidden}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => openModal(type)}
                className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                title={t.school.lessonTypeSettings.edit}
              >
                <Pencil size={16} />
              </button>
              <button
                type="button"
                onClick={() => toggle(type)}
                className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                title={type.archived ? t.school.lessonTypeSettings.restore : t.school.lessonTypeSettings.hide}
              >
                {type.archived ? <Eye size={16} /> : <EyeOff size={16} />}
              </button>
              {!type.code && (
                <button
                  type="button"
                  onClick={() => remove(type)}
                  className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                  title={t.common.delete}
                >
                  <Trash2 size={16} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <p className="border-t border-slate-100 px-6 py-3 text-xs text-slate-400">
        {t.school.lessonTypeSettings.builtinHint}
      </p>

      {modal && (
        <Modal
          open
          onClose={() => setModal(null)}
          title={modal === 'new' ? t.school.lessonTypeSettings.add : t.school.lessonTypeSettings.edit}
          size="sm"
        >
          <form onSubmit={submit} className="space-y-4">
            <Input
              label={`${t.school.lessonTypeSettings.name} *`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              autoFocus
            />
            {error && <p className="text-sm text-rose-600">{error}</p>}
            <div className="flex justify-end gap-3 pt-2">
              <Button type="button" variant="secondary" onClick={() => setModal(null)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" disabled={saving || !name.trim()}>
                {saving ? t.common.saving : t.common.save}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

/** A `LessonTypeDto` in the shape `lessonTypeLabel` reads. */
const refOf = (type: LessonTypeDto) => ({
  lessonTypeId: type.id,
  lessonTypeCode: type.code,
  lessonTypeName: type.name,
});
