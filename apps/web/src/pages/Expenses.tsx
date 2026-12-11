import { useState, type FormEvent } from 'react';
import { expensesApi } from '@/api/resources';
import { useExpenses, useRefresh } from '@/queries/hooks';
import { qk } from '@/queries/keys';
import { ApiError } from '@/api/http';
import { formatCurrency, formatDate, getMonthKey, getMonthLabel } from '@/lib/format';
import { PageHeader, Button, Modal, Input, Select, EmptyState, Spinner } from '@/components/ui';
import { Receipt, Plus, Trash2, ChevronLeft, ChevronRight, TrendingDown } from 'lucide-react';
import type { Expense, ExpenseInsert, ExpenseCategory } from '@/types/database';
import { useI18n } from '@/i18n';
import { useCan } from '@/lib/permissions';
import { ask } from '@/lib/feedback';
import { phoneCardLabels } from '@/lib/phoneCards';

/** Expenses feed the dashboard's net figures, so both families move together. */
const EXPENSE_KEYS = [qk.expenses.all, qk.dashboard.all];

const emptyForm: ExpenseInsert = {
  category: 'other',
  description: '',
  amount: 0,
  expenseDate: new Date().toISOString().slice(0, 10),
  vendor: '',
};

const CATEGORIES: ExpenseCategory[] = ['rent', 'salaries', 'supplies', 'utilities', 'marketing', 'other'];

const categoryColors: Record<string, string> = {
  rent: 'bg-blue-50 text-blue-700',
  salaries: 'bg-teal-50 text-teal-700',
  supplies: 'bg-amber-50 text-amber-700',
  utilities: 'bg-indigo-50 text-indigo-700',
  marketing: 'bg-rose-50 text-rose-700',
  other: 'bg-slate-100 text-slate-600',
};

export function Expenses() {
  const can = useCan();
  const { t } = useI18n();
  // One query instead of a manual fetch + useState pair; the list refreshes
  // itself after every mutation through key invalidation.
  const { data, isLoading: loading } = useExpenses({ pageSize: 100 });
  const expenses = (data?.items ?? []) as Expense[];
  const [monthDate, setMonthDate] = useState(new Date());
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<ExpenseInsert>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const monthKey = getMonthKey(monthDate);

  const refresh = useRefresh(EXPENSE_KEYS);

  const changeMonth = (delta: number) => {
    const d = new Date(monthDate);
    d.setMonth(d.getMonth() + delta);
    setMonthDate(d);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      // No organizationId in the body — it comes from the caller's token — and
      // no logAction call, because the server records the audit row itself.
      await expensesApi.create({ ...form, vendor: form.vendor || null });
      setModalOpen(false);
      setForm(emptyForm);
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.expenses.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (e: Expense) => {
    if (!(await ask({ message: t.expenses.confirmDelete, action: 'delete' }))) return;
    await expensesApi.remove(e.id);
    await refresh();
  };

  const monthExpenses = expenses.filter((e) => e.expenseDate.startsWith(monthKey));
  const total = monthExpenses.reduce((sum, e) => sum + Number(e.amount), 0);

  const byCategory = CATEGORIES.map((cat) => ({
    category: cat,
    label: t.expenseCategories[cat],
    total: monthExpenses.filter((e) => e.category === cat).reduce((sum, e) => sum + Number(e.amount), 0),
    count: monthExpenses.filter((e) => e.category === cat).length,
  }));

  return (
    <div>
      <PageHeader
        title={t.expenses.title}
        subtitle={t.expenses.subtitle}
        action={can('expenses.create') &&
          <Button onClick={() => { setForm(emptyForm); setError(null); setModalOpen(true); }}>
            <Plus size={18} /> {t.expenses.add}
          </Button>
        }
      />

      {/* Month selector */}
      <div className="mb-4 flex items-center gap-3">
        <button onClick={() => changeMonth(-1)} className="rounded-lg border border-slate-300 p-2 text-slate-600 transition hover:bg-slate-50">
          <ChevronLeft size={18} />
        </button>
        <div className="min-w-[180px] text-center">
          <span className="text-base font-semibold text-slate-900">{getMonthLabel(monthDate)}</span>
        </div>
        <button onClick={() => changeMonth(1)} className="rounded-lg border border-slate-300 p-2 text-slate-600 transition hover:bg-slate-50">
          <ChevronRight size={18} />
        </button>
      </div>

      {/* Summary */}
      <div className="mb-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <TrendingDown size={20} className="text-rose-500" />
          <span className="text-sm font-medium text-slate-500">{t.expenses.totalFor(getMonthLabel(monthDate))}</span>
        </div>
        <p className="mt-2 text-3xl font-bold text-slate-900">{formatCurrency(total)}</p>
      </div>

      {/* Category breakdown */}
      {monthExpenses.length > 0 && (
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {byCategory.map((c) => (
            <div key={c.category} className="rounded-xl border border-slate-200 bg-white p-3 text-center shadow-sm">
              <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${categoryColors[c.category]}`}>
                {c.label}
              </span>
              <p className="mt-2 text-sm font-bold text-slate-900">{formatCurrency(c.total)}</p>
              <p className="text-xs text-slate-400">{t.expenses.entryCount(c.count)}</p>
            </div>
          ))}
        </div>
      )}

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <Spinner />
        ) : monthExpenses.length === 0 ? (
          <EmptyState
            icon={<Receipt size={32} />}
            title={t.expenses.emptyTitle}
            description={t.expenses.emptyBody}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full phone-cards" style={phoneCardLabels([t.common.date, t.expenses.category, t.common.description, t.expenses.vendor, t.common.amount, t.common.actions])}>
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-6 py-3">{t.common.date}</th>
                  <th className="px-6 py-3">{t.expenses.category}</th>
                  <th className="px-6 py-3">{t.common.description}</th>
                  <th className="px-6 py-3">{t.expenses.vendor}</th>
                  <th className="px-6 py-3">{t.common.amount}</th>
                  <th className="px-6 py-3 text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {monthExpenses.map((e) => (
                  <tr key={e.id} className="transition hover:bg-slate-50/50">
                    <td className="px-6 py-4 text-sm text-slate-600">{formatDate(e.expenseDate)}</td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${categoryColors[e.category]}`}>
                        {t.expenseCategories[e.category]}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-900">{e.description}</td>
                    <td className="px-6 py-4 text-sm text-slate-500">{e.vendor || '—'}</td>
                    <td className="px-6 py-4 text-sm font-medium text-slate-900">{formatCurrency(Number(e.amount))}</td>
                    <td data-phone="actions" className="px-6 py-4">
                      <div className="flex justify-end">
                        {can('expenses.delete') && (
                          <button
                            onClick={() => handleDelete(e)}
                            className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600"
                            title={t.common.delete}
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-200 bg-slate-50">
                  <td colSpan={4} className="px-6 py-3 text-sm font-semibold text-slate-700">{t.common.total}</td>
                  <td data-label={t.common.amount} className="px-6 py-3 text-sm font-bold text-slate-900">{formatCurrency(total)}</td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Add Expense Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={t.expenses.add} size="md">
        <form onSubmit={handleSubmit} className="space-y-4">
          <Select label={t.expenses.category} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as ExpenseCategory })}>
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>{t.expenseCategories[cat]}</option>
            ))}
          </Select>
          <Input label={`${t.common.description} *`} required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <div className="grid grid-cols-2 gap-4">
            <Input label={`${t.common.amountCurrency} *`} type="number" step="0.01" min={0} required value={form.amount || ''} onChange={(e) => setForm({ ...form, amount: parseFloat(e.target.value) || 0 })} />
            <Input label={`${t.common.date} *`} type="date" required value={form.expenseDate} onChange={(e) => setForm({ ...form, expenseDate: e.target.value })} />
          </div>
          <Input label={t.expenses.vendor} value={form.vendor ?? ''} onChange={(e) => setForm({ ...form, vendor: e.target.value })} />
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>{t.common.cancel}</Button>
            <Button type="submit" disabled={saving}>{saving ? t.common.saving : t.expenses.add}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
