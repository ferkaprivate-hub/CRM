import { useState, type FormEvent } from 'react';
import { HandCoins, Pencil, Plus, Trash2 } from 'lucide-react';
import { currentMonthKey } from '@edu/core';
import { SALARY_TYPES, type SalaryTariffDto, type SalaryType } from '@edu/contracts';
import { salariesApi } from '@/api/salaries';
import { ApiError } from '@/api/http';
import { Button, Input, Modal, Spinner } from '@/components/ui';
import { useI18n } from '@/i18n';
import { labelOf } from '@/i18n/text';
import { ask, notify } from '@/lib/feedback';
import { formatCurrency, formatMonth } from '@/lib/format';
import { useCan } from '@/lib/permissions';
import { useRefresh } from '@/queries/hooks';
import { SALARY_KEYS } from '@/queries/keys';
import { useSalaryTariffs } from '@/queries/salaries';

interface TariffForm {
  type: SalaryType;
  name: string;
  amount: string;
}

/**
 * Settings → Salary tariffs. A course centre's own, shown with `salaries.view`
 * and changed with `salaries.tariffs` — its own permissions, so it sits outside
 * the "change settings" fieldset, like the Features tab.
 *
 * A new amount applies from this month; earlier months keep what they were
 * worked out with. The type never changes: a different type is another tariff.
 */
export function SalaryTariffSettings() {
  const { t } = useI18n();
  const can = useCan();
  const mayEdit = can('salaries.tariffs');
  const { data: tariffs, isLoading } = useSalaryTariffs();
  const refresh = useRefresh(SALARY_KEYS);
  const [thisMonth] = useState(() => currentMonthKey('Asia/Tashkent'));

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<SalaryTariffDto | null>(null);
  const [form, setForm] = useState<TariffForm>({ type: 'per_lesson', name: '', amount: '' });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const openAdd = (type: SalaryType) => {
    setEditing(null);
    setForm({ type, name: '', amount: '' });
    setError(null);
    setOpen(true);
  };

  const openEdit = (tariff: SalaryTariffDto) => {
    setEditing(tariff);
    setForm({ type: tariff.type, name: tariff.name, amount: String(tariff.amount) });
    setError(null);
    setOpen(true);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const amount = Number(form.amount);
    try {
      if (editing) {
        await salariesApi.updateTariff(editing.id, { name: form.name.trim(), amount });
      } else {
        await salariesApi.createTariff({ type: form.type, name: form.name.trim(), amount });
      }
      setOpen(false);
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.salaries.tariffs.failed);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (tariff: SalaryTariffDto) => {
    if (!(await ask({ message: t.salaries.tariffs.confirmDelete(tariff.name), action: 'delete' }))) return;
    try {
      await salariesApi.removeTariff(tariff.id);
    } catch (err) {
      // Refused while a teacher is on it this month: the server says what to do.
      notify.error(err instanceof ApiError ? err.message : t.salaries.tariffs.failed);
    }
    await refresh();
  };

  if (isLoading) return <Spinner />;
  const list = tariffs ?? [];
  const amountChanged = editing !== null && form.amount !== '' && Number(form.amount) !== editing.amount;

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500">{t.salaries.tariffs.hint}</p>
      {!mayEdit && <p className="rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-600">{t.salaries.tariffs.viewOnly}</p>}

      {SALARY_TYPES.map((type) => {
        const ofType = list.filter((tariff) => tariff.type === type);
        return (
          <section key={type} className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
              <div className="flex items-center gap-2">
                <HandCoins size={18} className="text-slate-400" />
                <h3 className="text-base font-semibold text-slate-900">{labelOf(t.salaries.types, type)}</h3>
              </div>
              {mayEdit && (
                <Button size="sm" variant="secondary" onClick={() => openAdd(type)}>
                  <Plus size={16} /> {t.salaries.tariffs.add}
                </Button>
              )}
            </div>
            {ofType.length === 0 ? (
              <p className="px-5 py-4 text-sm text-slate-500">{t.salaries.tariffs.none}</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {ofType.map((tariff) => (
                  <li key={tariff.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3">
                    <span className="min-w-[8rem] font-medium text-slate-900">{tariff.name}</span>
                    <span className="text-sm font-semibold text-slate-900">
                      {t.salaries.rate(formatCurrency(tariff.amount), labelOf(t.salaries.unit, type))}
                    </span>
                    <span className="text-xs text-slate-500">{t.salaries.tariffs.since(formatMonth(tariff.amountFrom))}</span>
                    <span className="text-xs text-slate-500">{t.salaries.tariffs.teachers(tariff.teacherCount)}</span>
                    {mayEdit && (
                      <span className="ml-auto flex gap-1">
                        <button onClick={() => openEdit(tariff)} title={t.common.edit} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600">
                          <Pencil size={16} />
                        </button>
                        <button onClick={() => void remove(tariff)} title={t.common.delete} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600">
                          <Trash2 size={16} />
                        </button>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? t.salaries.tariffs.edit : t.salaries.tariffs.add} size="sm">
        <form onSubmit={submit} className="space-y-4">
          <div>
            <p className="mb-1.5 text-sm font-medium text-slate-700">{t.common.type}</p>
            <p className="text-sm text-slate-900">{labelOf(t.salaries.types, form.type)}</p>
            {editing && <p className="mt-1 text-xs text-slate-500">{t.salaries.tariffs.typeLocked}</p>}
          </div>
          <Input
            label={`${t.salaries.tariffs.name} *`}
            required
            maxLength={100}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          <Input
            label={`${t.common.amountCurrency} *`}
            type="number"
            min={1}
            step="1"
            required
            value={form.amount}
            onChange={(e) => setForm({ ...form, amount: e.target.value })}
            hint={form.amount ? t.salaries.rate(formatCurrency(Number(form.amount)), labelOf(t.salaries.unit, form.type)) : undefined}
          />
          {amountChanged && editing && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
              {t.salaries.tariffs.amountNote(formatMonth(thisMonth), formatCurrency(editing.amount))}
            </p>
          )}
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>{t.common.cancel}</Button>
            <Button type="submit" disabled={saving}>
              {saving ? t.common.saving : editing ? t.common.saveChanges : t.salaries.tariffs.add}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
