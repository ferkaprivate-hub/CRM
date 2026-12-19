import { useState, type FormEvent } from 'react';
import { expensesApi } from '@/api/resources';
import { currentDate } from '@edu/core';
import { NO_OFFICE } from '@edu/contracts';
import { useAllOffices, useDebouncedValue, useExpenses, useExpenseSummary, useRefresh } from '@/queries/hooks';
import { qk } from '@/queries/keys';
import { ApiError } from '@/api/http';
import { formatCurrency, formatDate, getMonthKey, getMonthLabel } from '@/lib/format';
import { PageHeader, Button, Modal, Input, Select, EmptyState, Spinner } from '@/components/ui';
import { Pagination } from '@/components/Pagination';
import { usePages, useWithin } from '@/lib/usePages';
import { Receipt, Plus, Pencil, Search, Trash2, ChevronLeft, ChevronRight, TrendingDown } from 'lucide-react';
import type { Expense, ExpenseInsert, ExpenseCategory } from '@/types/database';
import { useI18n } from '@/i18n';
import { useCan } from '@/lib/permissions';
import { ask } from '@/lib/feedback';
import { phoneCardLabels } from '@/lib/phoneCards';

/** Expenses feed the dashboard's net figures, so both families move together. */
const EXPENSE_KEYS = [qk.expenses.all, qk.dashboard.all];

const emptyForm = (officeId: string | null): ExpenseInsert => ({
  category: 'other',
  description: '',
  amount: 0,
  expenseDate: currentDate('Asia/Tashkent'),
  vendor: '',
  officeId,
});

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
  const [monthDate, setMonthDate] = useState(new Date());
  const [search, setSearch] = useState('');
  /** 'all', a branch's id, or `none`: the ones that have no branch yet. */
  const [officeFilter, setOfficeFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [form, setForm] = useState<ExpenseInsert>(() => emptyForm(null));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // An expense may belong to a branch; an organization without branches sees none of it.
  const { data: offices = [] } = useAllOffices();
  const showOffice = offices.length > 0;

  const monthKey = getMonthKey(monthDate);
  // The server filters by month, branch and search, pages the list and adds it
  // up: the sums are the whole month's, however many expenses it has.
  const pages = usePages();
  const term = useDebouncedValue(search.trim());
  const ofMonth = { month: monthKey, officeId: officeFilter === 'all' ? undefined : officeFilter };
  const filtering = Boolean(term) || officeFilter !== 'all';
  const { data, isLoading: loading, isPlaceholderData: turning } = useExpenses({
    ...ofMonth,
    search: term || undefined,
    page: pages.page,
    pageSize: pages.perPage,
  });
  useWithin(pages, data?.total);
  const { data: summary } = useExpenseSummary(ofMonth);
  // Under the list: what the rows found come to, on every page of them.
  const { data: found } = useExpenseSummary({ ...ofMonth, search: term || undefined });

  const refresh = useRefresh(EXPENSE_KEYS);

  const changeMonth = (delta: number) => {
    setMonthDate(new Date(monthDate.getFullYear(), monthDate.getMonth() + delta, 1));
    pages.restart();
  };

  const openAdd = () => {
    setEditing(null);
    // Looking at one branch, its expense is what is being added.
    setForm(emptyForm(offices.some((o) => o.id === officeFilter) ? officeFilter : null));
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (e: Expense) => {
    setEditing(e);
    setForm({
      category: e.category,
      description: e.description,
      amount: Number(e.amount),
      expenseDate: e.expenseDate,
      vendor: e.vendor ?? '',
      officeId: e.officeId,
    });
    setError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      // No organizationId in the body — it comes from the caller's token — and
      // no logAction call, because the server records the audit row itself.
      const body = { ...form, vendor: form.vendor || null };
      if (editing) await expensesApi.update(editing.id, body);
      else await expensesApi.create(body);
      setModalOpen(false);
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

  const byCategory = CATEGORIES.map((category) => {
    const sums = summary?.byCategory.find((c) => c.category === category);
    return { category, label: t.expenseCategories[category], total: sums?.total ?? 0, count: sums?.count ?? 0 };
  });

  return (
    // Room below the list from `lg` up, where the support chat button floats over the corner (as on Groups).
    <div className="lg:pb-20">
      <PageHeader
        title={t.expenses.title}
        subtitle={t.expenses.subtitle}
        action={can('expenses.create') &&
          <Button onClick={openAdd}>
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
        <p className="mt-2 text-3xl font-bold text-slate-900">{summary ? formatCurrency(summary.total) : '—'}</p>
      </div>

      {/* Category breakdown */}
      {summary && summary.count > 0 && (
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

      {/* Search, and the branch when there are any. "No office" finds the ones still to be given one. */}
      <div ref={pages.top} className="mb-4 flex scroll-mt-[calc(5rem_+_var(--safe-top))] flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              pages.restart();
            }}
            maxLength={100}
            placeholder={t.expenses.searchPlaceholder}
            className="w-full rounded-lg border border-slate-300 py-2 pl-10 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
          />
        </div>
        {showOffice && (
          <select
            value={officeFilter}
            onChange={(e) => {
              setOfficeFilter(e.target.value);
              pages.restart();
            }}
            aria-label={t.common.office}
            className="truncate rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500 sm:max-w-[16rem]"
          >
            <option value="all">{t.common.allOffices}</option>
            {offices.map((o) => (
              <option key={o.id} value={o.id}>{o.name}</option>
            ))}
            <option value={NO_OFFICE}>{t.common.noOffice}</option>
          </select>
        )}
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading || !data ? (
          <Spinner />
        ) : data.total === 0 ? (
          <EmptyState
            icon={<Receipt size={32} />}
            title={filtering ? t.common.nothingFoundTitle : t.expenses.emptyTitle}
            description={filtering ? t.common.nothingFoundBody : t.expenses.emptyBody}
          />
        ) : (
          <div className={`overflow-x-auto transition-opacity ${turning ? 'pointer-events-none opacity-50 delay-150' : ''}`}>
            <table
              className="w-full phone-cards"
              style={phoneCardLabels([
                t.common.date,
                t.expenses.category,
                t.common.description,
                t.expenses.vendor,
                ...(showOffice ? [t.common.office] : []),
                t.common.amount,
                t.common.actions,
              ])}
            >
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-6 py-3">{t.common.date}</th>
                  <th className="px-6 py-3">{t.expenses.category}</th>
                  <th className="px-6 py-3">{t.common.description}</th>
                  <th className="px-6 py-3">{t.expenses.vendor}</th>
                  {showOffice && <th className="px-6 py-3">{t.common.office}</th>}
                  <th className="px-6 py-3">{t.common.amount}</th>
                  <th className="px-6 py-3 text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data.items as Expense[]).map((e) => (
                  <tr key={e.id} className="transition hover:bg-slate-50/50">
                    <td className="px-6 py-4 text-sm text-slate-600">{formatDate(e.expenseDate)}</td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${categoryColors[e.category]}`}>
                        {t.expenseCategories[e.category]}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-900">{e.description}</td>
                    <td className="px-6 py-4 text-sm text-slate-500">{e.vendor || '—'}</td>
                    {showOffice && (
                      <td className="px-6 py-4 text-sm">
                        {e.officeName ? (
                          <span className="inline-flex items-center rounded-md bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700">{e.officeName}</span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    )}
                    <td className="px-6 py-4 text-sm font-medium text-slate-900">{formatCurrency(Number(e.amount))}</td>
                    <td data-phone="actions" className="px-6 py-4">
                      <div className="flex justify-end gap-1">
                        {can('expenses.update') && (
                          <button
                            onClick={() => openEdit(e)}
                            className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600"
                            title={t.common.edit}
                          >
                            <Pencil size={16} />
                          </button>
                        )}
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
                  <td colSpan={showOffice ? 5 : 4} className="px-6 py-3 text-sm font-semibold text-slate-700">{t.common.total}</td>
                  <td data-label={t.common.amount} className="px-6 py-3 text-sm font-bold text-slate-900">{found ? formatCurrency(found.total) : '—'}</td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        {data && data.total > 0 && <Pagination {...pages} total={data.total} />}
      </div>

      {/* Add or edit an expense */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? t.expenses.editTitle : t.expenses.add} size="md">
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
          {showOffice && (
            <Select label={t.common.office} value={form.officeId ?? ''} onChange={(e) => setForm({ ...form, officeId: e.target.value || null })}>
              <option value="">{t.common.noOffice}</option>
              {offices.map((o) => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </Select>
          )}
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>{t.common.cancel}</Button>
            <Button type="submit" disabled={saving}>{saving ? t.common.saving : editing ? t.common.saveChanges : t.expenses.add}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
