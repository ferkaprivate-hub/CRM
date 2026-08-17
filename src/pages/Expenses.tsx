import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '@/lib/supabase';
import { formatCurrency, formatDate, getMonthKey, getMonthLabel } from '@/lib/format';
import { PageHeader, Button, Modal, Input, Select, Textarea, EmptyState, Spinner } from '@/components/ui';
import { Receipt, Plus, Trash2, ChevronLeft, ChevronRight, TrendingDown } from 'lucide-react';
import { logAction } from '@/lib/logger';
import { useAuth } from '@/lib/auth';
import type { Expense, ExpenseInsert, ExpenseCategory } from '@/types/database';

const emptyForm: ExpenseInsert = {
  category: 'other',
  description: '',
  amount: 0,
  expense_date: new Date().toISOString().slice(0, 10),
  vendor: '',
};

const categoryLabels: Record<ExpenseCategory, string> = {
  rent: 'Rent',
  salaries: 'Salaries',
  supplies: 'Supplies',
  utilities: 'Utilities',
  marketing: 'Marketing',
  other: 'Other',
};

const categoryColors: Record<string, string> = {
  rent: 'bg-blue-50 text-blue-700',
  salaries: 'bg-teal-50 text-teal-700',
  supplies: 'bg-amber-50 text-amber-700',
  utilities: 'bg-indigo-50 text-indigo-700',
  marketing: 'bg-rose-50 text-rose-700',
  other: 'bg-slate-100 text-slate-600',
};

export function Expenses() {
  const { organization } = useAuth();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [monthDate, setMonthDate] = useState(new Date());
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<ExpenseInsert>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const monthKey = getMonthKey(monthDate);

  const fetchExpenses = async () => {
    setLoading(true);
    const { data, error } = await supabase.from('expenses').select('*').eq('organization_id', organization?.id).order('expense_date', { ascending: false });
    if (error) setError(error.message);
    setExpenses(data ?? []);
    setLoading(false);
  };

  useEffect(() => {
    fetchExpenses();
  }, []);

  const changeMonth = (delta: number) => {
    const d = new Date(monthDate);
    d.setMonth(d.getMonth() + delta);
    setMonthDate(d);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const payload = { ...form, vendor: form.vendor || null, organization_id: organization?.id };
    const { error } = await supabase.from('expenses').insert(payload);
    setSaving(false);
    if (error) {
      setError(error.message);
    } else {
      await logAction({
        entity_type: 'expense',
        entity_id: null,
        entity_name: form.description,
        action: 'created',
        description: `Expense "${form.description}" (${formatCurrency(form.amount)}) added`,
      });
      setModalOpen(false);
      setForm(emptyForm);
      fetchExpenses();
    }
  };

  const handleDelete = async (e: Expense) => {
    if (!confirm('Delete this expense record?')) return;
    await supabase.from('expenses').delete().eq('id', e.id);
    await logAction({
      entity_type: 'expense',
      entity_id: e.id,
      entity_name: e.description,
      action: 'deleted',
      description: `Expense "${e.description}" (${formatCurrency(Number(e.amount))}) deleted`,
    });
    fetchExpenses();
  };

  const monthExpenses = expenses.filter((e) => e.expense_date.startsWith(monthKey));
  const total = monthExpenses.reduce((sum, e) => sum + Number(e.amount), 0);

  const byCategory = (Object.keys(categoryLabels) as ExpenseCategory[]).map((cat) => ({
    category: cat,
    label: categoryLabels[cat],
    total: monthExpenses.filter((e) => e.category === cat).reduce((sum, e) => sum + Number(e.amount), 0),
    count: monthExpenses.filter((e) => e.category === cat).length,
  }));

  return (
    <div>
      <PageHeader
        title="Expenses"
        subtitle="Track center expenses to monitor your financial health."
        action={
          <Button onClick={() => { setForm(emptyForm); setError(null); setModalOpen(true); }}>
            <Plus size={18} /> Add Expense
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
          <span className="text-sm font-medium text-slate-500">Total Expenses — {getMonthLabel(monthDate)}</span>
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
              <p className="text-xs text-slate-400">{c.count} {c.count === 1 ? 'entry' : 'entries'}</p>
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
            title="No expenses this month"
            description="Add an expense to start tracking your center's spending."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-6 py-3">Date</th>
                  <th className="px-6 py-3">Category</th>
                  <th className="px-6 py-3">Description</th>
                  <th className="px-6 py-3">Vendor</th>
                  <th className="px-6 py-3">Amount</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {monthExpenses.map((e) => (
                  <tr key={e.id} className="transition hover:bg-slate-50/50">
                    <td className="px-6 py-4 text-sm text-slate-600">{formatDate(e.expense_date)}</td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${categoryColors[e.category]}`}>
                        {categoryLabels[e.category]}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-900">{e.description}</td>
                    <td className="px-6 py-4 text-sm text-slate-500">{e.vendor || '—'}</td>
                    <td className="px-6 py-4 text-sm font-medium text-slate-900">{formatCurrency(Number(e.amount))}</td>
                    <td className="px-6 py-4">
                      <div className="flex justify-end">
                        <button
                          onClick={() => handleDelete(e)}
                          className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-200 bg-slate-50">
                  <td colSpan={4} className="px-6 py-3 text-sm font-semibold text-slate-700">Total</td>
                  <td className="px-6 py-3 text-sm font-bold text-slate-900">{formatCurrency(total)}</td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Add Expense Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Expense" size="md">
        <form onSubmit={handleSubmit} className="space-y-4">
          <Select label="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as ExpenseCategory })}>
            <option value="rent">Rent</option>
            <option value="salaries">Salaries</option>
            <option value="supplies">Supplies</option>
            <option value="utilities">Utilities</option>
            <option value="marketing">Marketing</option>
            <option value="other">Other</option>
          </Select>
          <Input label="Description *" required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <div className="grid grid-cols-2 gap-4">
            <Input label="Amount ($) *" type="number" step="0.01" min={0} required value={form.amount || ''} onChange={(e) => setForm({ ...form, amount: parseFloat(e.target.value) || 0 })} />
            <Input label="Date *" type="date" required value={form.expense_date} onChange={(e) => setForm({ ...form, expense_date: e.target.value })} />
          </div>
          <Input label="Vendor" value={form.vendor ?? ''} onChange={(e) => setForm({ ...form, vendor: e.target.value })} />
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Add Expense'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
