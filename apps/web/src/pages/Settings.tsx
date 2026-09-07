import { useState, type FormEvent } from 'react';
import { discountsApi, officesApi, settingsApi } from '@/api/resources';
import { useDiscounts, useOffices, useRefresh, useSettings } from '@/queries/hooks';
import { FINANCE_KEYS, qk } from '@/queries/keys';
import { ApiError } from '@/api/http';
import { formatCurrency } from '@/lib/format';
import { PageHeader, Button, Modal, Input, Badge, Spinner, EmptyState } from '@/components/ui';
import { Building2, Plus, Pencil, Trash2, CreditCard, BarChart3, X, Percent, Tag, BookMarked } from 'lucide-react';
import type { Office, OfficeInsert, Discount, DiscountInsert } from '@/types/database';

/** Office names are flattened onto student and group rows. */
const OFFICE_KEYS = [qk.offices.all, qk.students.all, qk.courses.all, qk.staff.all];
/** A discount changes what every affected month bills, so money moves with it. */
const DISCOUNT_KEYS = [qk.discounts.all, ...FINANCE_KEYS];
const SETTINGS_KEYS = [qk.settings];

export function Settings() {
  const { data: settings, isLoading: loading } = useSettings();
  const { data: officeData } = useOffices({ pageSize: 100 });
  const offices = officeData?.items ?? [];
  const { data: discountData } = useDiscounts({ pageSize: 100 });
  const discounts = discountData?.items ?? [];

  const refreshOffices = useRefresh(OFFICE_KEYS);
  const refreshDiscounts = useRefresh(DISCOUNT_KEYS);
  const refreshSettings = useRefresh(SETTINGS_KEYS);

  /**
   * One idempotent PATCH for whichever list changed.
   *
   * The old screen made six separate calls that each read an array, appended to
   * it and wrote the whole thing back — so two people editing settings at the
   * same time silently discarded one of their changes.
   */
  const saveSettings = async (patch: Record<string, string[]>) => {
    await settingsApi.update(patch);
    await refreshSettings();
  };
  const [tab, setTab] = useState<'offices' | 'payment' | 'levels' | 'subjects' | 'discounts'>('offices');

  // Office modal
  const [officeModalOpen, setOfficeModalOpen] = useState(false);
  const [editingOffice, setEditingOffice] = useState<Office | null>(null);
  const [officeForm, setOfficeForm] = useState<OfficeInsert>({ name: '', address: '', phone: '', isActive: true });
  const [savingOffice, setSavingOffice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Payment methods
  const [newMethod, setNewMethod] = useState('');
  const [savingMethods, setSavingMethods] = useState(false);

  // Group levels
  const [newLevel, setNewLevel] = useState('');
  const [savingLevels, setSavingLevels] = useState(false);

  // Subjects
  const [newSubject, setNewSubject] = useState('');
  const [savingSubjects, setSavingSubjects] = useState(false);

  // Discounts
  const [discountModalOpen, setDiscountModalOpen] = useState(false);
  const [editingDiscount, setEditingDiscount] = useState<Discount | null>(null);
  const [discountForm, setDiscountForm] = useState<DiscountInsert>({ name: '', description: '', type: 'amount', value: 0, isActive: true });
  const [savingDiscount, setSavingDiscount] = useState(false);
  const [discountError, setDiscountError] = useState<string | null>(null);


  // Office handlers
  const openAddOffice = () => {
    setEditingOffice(null);
    setOfficeForm({ name: '', address: '', phone: '', isActive: true });
    setError(null);
    setOfficeModalOpen(true);
  };

  const openEditOffice = (o: Office) => {
    setEditingOffice(o);
    setOfficeForm({ name: o.name, address: o.address ?? '', phone: o.phone ?? '', isActive: o.isActive });
    setError(null);
    setOfficeModalOpen(true);
  };

  const handleOfficeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSavingOffice(true);
    setError(null);
    const payload = {
      ...officeForm,
      address: officeForm.address || null,
      phone: officeForm.phone || null,
    };

    try {
      if (editingOffice) {
        await officesApi.update(editingOffice.id, payload);
      } else {
        await officesApi.create(payload);
      }
      setOfficeModalOpen(false);
      await refreshOffices();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save the office.');
    } finally {
      setSavingOffice(false);
    }
  };

  const handleOfficeDelete = async (o: Office) => {
    if (!confirm(`Delete office "${o.name}"? Students and groups in this office will lose their office assignment.`)) return;
    await officesApi.remove(o.id);
    await refreshOffices();
  };

  // Payment methods handlers
  const addMethod = () => {
    if (!newMethod.trim() || !settings) return;
    const methods = [...settings.paymentMethods, newMethod.trim().toLowerCase()];
    setSavingMethods(true);
    void saveSettings({ paymentMethods: methods }).then(() => {
      setNewMethod('');
      setSavingMethods(false);
    });
  };

  const removeMethod = (m: string) => {
    if (!settings) return;
    const methods = settings.paymentMethods.filter((x) => x !== m);
    void saveSettings({ paymentMethods: methods }).then(() => {
    });
  };

  // Group levels handlers
  const addLevel = () => {
    if (!newLevel.trim() || !settings) return;
    const levels = [...settings.groupLevels, newLevel.trim().toLowerCase()];
    setSavingLevels(true);
    void saveSettings({ groupLevels: levels }).then(() => {
      setNewLevel('');
      setSavingLevels(false);
    });
  };

  const removeLevel = (l: string) => {
    if (!settings) return;
    const levels = settings.groupLevels.filter((x) => x !== l);
    void saveSettings({ groupLevels: levels }).then(() => {
    });
  };

  // Subjects handlers
  const addSubject = () => {
    if (!newSubject.trim() || !settings) return;
    const subjects = [...settings.subjects, newSubject.trim()];
    setSavingSubjects(true);
    void saveSettings({ subjects }).then(() => {
      setNewSubject('');
      setSavingSubjects(false);
    });
  };

  const removeSubject = (s: string) => {
    if (!settings) return;
    const subjects = settings.subjects.filter((x) => x !== s);
    void saveSettings({ subjects });
  };

  // Discount handlers
  const openAddDiscount = () => {
    setEditingDiscount(null);
    setDiscountForm({ name: '', description: '', type: 'amount', value: 0, isActive: true });
    setDiscountError(null);
    setDiscountModalOpen(true);
  };

  const openEditDiscount = (d: Discount) => {
    setEditingDiscount(d);
    setDiscountForm({ name: d.name, description: d.description ?? '', type: d.type, value: d.value, isActive: d.isActive });
    setDiscountError(null);
    setDiscountModalOpen(true);
  };

  const handleDiscountSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSavingDiscount(true);
    setDiscountError(null);
    const payload = { ...discountForm, description: discountForm.description || null };

    try {
      if (editingDiscount) {
        await discountsApi.update(editingDiscount.id, payload);
      } else {
        await discountsApi.create(payload);
      }
      setDiscountModalOpen(false);
      await refreshDiscounts();
    } catch (err) {
      // The server range-checks a percentage discount, so a 500% value comes
      // back with a real message instead of being silently stored.
      setDiscountError(
        err instanceof ApiError ? err.message : 'Could not save the discount.',
      );
    } finally {
      setSavingDiscount(false);
    }
  };

  const handleDiscountDelete = async (d: Discount) => {
    if (!confirm(`Delete discount "${d.name}"? This will remove it from all students it's applied to.`)) return;
    await discountsApi.remove(d.id);
    await refreshDiscounts();
  };

  if (loading) return <Spinner />;

  const tabs = [
    { key: 'offices' as const, label: 'Offices', icon: <Building2 size={16} /> },
    { key: 'payment' as const, label: 'Payment Types', icon: <CreditCard size={16} /> },
    { key: 'levels' as const, label: 'Group Levels', icon: <BarChart3 size={16} /> },
    { key: 'subjects' as const, label: 'Subjects', icon: <BookMarked size={16} /> },
    { key: 'discounts' as const, label: 'Discounts', icon: <Tag size={16} /> },
  ];

  return (
    <div>
      <PageHeader title="Settings" subtitle="Manage offices, payment types, and group levels." />

      {/* Tabs */}
      <div className="mb-4 flex gap-1 border-b border-slate-200">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
              tab === t.key ? 'border-sky-600 text-sky-700' : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {/* Offices tab */}
      {tab === 'offices' && (
        <div>
          <div className="mb-3 flex justify-end">
            <Button size="sm" onClick={openAddOffice}><Plus size={16} /> Add Office</Button>
          </div>
          {offices.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
              <EmptyState icon={<Building2 size={32} />} title="No offices yet" description="Add an office to start organizing students and groups by location." />
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {offices.map((o) => (
                <div key={o.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-100 text-sky-600">
                        <Building2 size={20} />
                      </div>
                      <div>
                        <h3 className="font-semibold text-slate-900">{o.name}</h3>
                        {o.isActive ? <Badge status="active" /> : <Badge status="inactive" />}
                      </div>
                    </div>
                    <div className="flex gap-1">
                      <button onClick={() => openEditOffice(o)} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600"><Pencil size={16} /></button>
                      <button onClick={() => handleOfficeDelete(o)} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600"><Trash2 size={16} /></button>
                    </div>
                  </div>
                  <div className="mt-4 space-y-1 text-sm text-slate-500">
                    {o.address && <p>{o.address}</p>}
                    {o.phone && <p>{o.phone}</p>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Payment types tab */}
      {tab === 'payment' && (
        <div className="max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2 text-slate-700">
            <CreditCard size={20} className="text-sky-600" />
            <h3 className="text-base font-semibold">Payment Types</h3>
          </div>
          <p className="mt-1 text-sm text-slate-500">These are the payment methods available when recording a student payment.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {settings?.paymentMethods.map((m) => (
              <div key={m} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5">
                <span className="text-sm font-medium capitalize text-slate-700">{m}</span>
                <button onClick={() => removeMethod(m)} className="text-slate-400 transition hover:text-rose-500"><X size={14} /></button>
              </div>
            ))}
          </div>
          <div className="mt-4 flex gap-2">
            <Input placeholder="Add new payment type..." value={newMethod} onChange={(e) => setNewMethod(e.target.value)} />
            <Button onClick={addMethod} disabled={savingMethods || !newMethod.trim()}><Plus size={16} /></Button>
          </div>
        </div>
      )}

      {/* Group levels tab */}
      {tab === 'levels' && (
        <div className="max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2 text-slate-700">
            <BarChart3 size={20} className="text-sky-600" />
            <h3 className="text-base font-semibold">Group Levels</h3>
          </div>
          <p className="mt-1 text-sm text-slate-500">These are the levels available when creating or editing a group.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {settings?.groupLevels.map((l) => (
              <div key={l} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5">
                <span className="text-sm font-medium capitalize text-slate-700">{l}</span>
                <button onClick={() => removeLevel(l)} className="text-slate-400 transition hover:text-rose-500"><X size={14} /></button>
              </div>
            ))}
          </div>
          <div className="mt-4 flex gap-2">
            <Input placeholder="Add new level..." value={newLevel} onChange={(e) => setNewLevel(e.target.value)} />
            <Button onClick={addLevel} disabled={savingLevels || !newLevel.trim()}><Plus size={16} /></Button>
          </div>
        </div>
      )}

      {/* Subjects tab */}
      {tab === 'subjects' && (
        <div className="max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2 text-slate-700">
            <BookMarked size={20} className="text-sky-600" />
            <h3 className="text-base font-semibold">Subjects</h3>
          </div>
          <p className="mt-1 text-sm text-slate-500">These subjects are available when creating groups and assigning teachers. Teachers can be assigned multiple subjects.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {settings?.subjects.map((s) => (
              <div key={s} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5">
                <span className="text-sm font-medium text-slate-700">{s}</span>
                <button onClick={() => removeSubject(s)} className="text-slate-400 transition hover:text-rose-500"><X size={14} /></button>
              </div>
            ))}
          </div>
          <div className="mt-4 flex gap-2">
            <Input placeholder="Add new subject..." value={newSubject} onChange={(e) => setNewSubject(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addSubject(); } }} />
            <Button onClick={addSubject} disabled={savingSubjects || !newSubject.trim()}><Plus size={16} /></Button>
          </div>
        </div>
      )}

      {/* Discounts tab */}
      {tab === 'discounts' && (
        <div>
          <div className="mb-3 flex justify-end">
            <Button size="sm" onClick={openAddDiscount}><Plus size={16} /> Add Discount</Button>
          </div>
          {discounts.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
              <EmptyState icon={<Tag size={32} />} title="No discounts yet" description="Add discount definitions here, then apply them to individual students from a group's student list." />
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {discounts.map((d) => (
                <div key={d.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-600">
                        {d.type === 'percent' ? <Percent size={20} /> : <Tag size={20} />}
                      </div>
                      <div>
                        <h3 className="font-semibold text-slate-900">{d.name}</h3>
                        {d.isActive ? <Badge status="active" /> : <Badge status="inactive" />}
                      </div>
                    </div>
                    <div className="flex gap-1">
                      <button onClick={() => openEditDiscount(d)} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600"><Pencil size={16} /></button>
                      <button onClick={() => handleDiscountDelete(d)} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600"><Trash2 size={16} /></button>
                    </div>
                  </div>
                  <div className="mt-4">
                    <span className="text-lg font-bold text-slate-900">
                      {d.type === 'percent' ? `${d.value}%` : formatCurrency(d.value)}
                    </span>
                    <span className="ml-2 text-sm text-slate-500">{d.type === 'percent' ? 'of monthly fee' : 'off per month'}</span>
                  </div>
                  {d.description && <p className="mt-2 text-sm text-slate-500">{d.description}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Office Modal */}
      <Modal open={officeModalOpen} onClose={() => setOfficeModalOpen(false)} title={editingOffice ? 'Edit Office' : 'Add Office'} size="sm">
        <form onSubmit={handleOfficeSubmit} className="space-y-4">
          <Input label="Office Name *" required value={officeForm.name} onChange={(e) => setOfficeForm({ ...officeForm, name: e.target.value })} />
          <Input label="Address" value={officeForm.address ?? ''} onChange={(e) => setOfficeForm({ ...officeForm, address: e.target.value })} />
          <Input label="Phone" value={officeForm.phone ?? ''} onChange={(e) => setOfficeForm({ ...officeForm, phone: e.target.value })} />
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
            <input type="checkbox" checked={officeForm.isActive} onChange={(e) => setOfficeForm({ ...officeForm, isActive: e.target.checked })} className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500" />
            Office is active
          </label>
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setOfficeModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={savingOffice}>{savingOffice ? 'Saving...' : editingOffice ? 'Save Changes' : 'Add Office'}</Button>
          </div>
        </form>
      </Modal>

      {/* Discount Modal */}
      <Modal open={discountModalOpen} onClose={() => setDiscountModalOpen(false)} title={editingDiscount ? 'Edit Discount' : 'Add Discount'} size="sm">
        <form onSubmit={handleDiscountSubmit} className="space-y-4">
          <Input label="Discount Name *" required value={discountForm.name} onChange={(e) => setDiscountForm({ ...discountForm, name: e.target.value })} />
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">Type *</label>
            <div className="flex gap-2">
              <button type="button" onClick={() => setDiscountForm({ ...discountForm, type: 'amount' })} className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium transition ${discountForm.type === 'amount' ? 'border-sky-500 bg-sky-50 text-sky-700' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}>Fixed Amount</button>
              <button type="button" onClick={() => setDiscountForm({ ...discountForm, type: 'percent' })} className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium transition ${discountForm.type === 'percent' ? 'border-sky-500 bg-sky-50 text-sky-700' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}>Percentage</button>
            </div>
          </div>
          <Input label={discountForm.type === 'percent' ? 'Percentage Value (%) *' : 'Amount (so\'m) *'} type="number" step="1" min={0} required value={discountForm.value || ''} onChange={(e) => setDiscountForm({ ...discountForm, value: parseFloat(e.target.value) || 0 })} />
          <Input label="Description" value={discountForm.description ?? ''} onChange={(e) => setDiscountForm({ ...discountForm, description: e.target.value })} />
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
            <input type="checkbox" checked={discountForm.isActive} onChange={(e) => setDiscountForm({ ...discountForm, isActive: e.target.checked })} className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500" />
            Discount is active
          </label>
          {discountError && <p className="text-sm text-rose-600">{discountError}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setDiscountModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={savingDiscount}>{savingDiscount ? 'Saving...' : editingDiscount ? 'Save Changes' : 'Add Discount'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
