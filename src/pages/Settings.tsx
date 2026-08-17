import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '@/lib/supabase';
import { formatCurrency } from '@/lib/format';
import { logAction } from '@/lib/logger';
import { PageHeader, Button, Modal, Input, Badge, Spinner, EmptyState } from '@/components/ui';
import { Settings as SettingsIcon, Building2, Plus, Pencil, Trash2, CreditCard, BarChart3, X, Percent, Tag, BookMarked } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import type { Office, OfficeInsert, Settings as SettingsType, Discount, DiscountInsert, DiscountType } from '@/types/database';

export function Settings() {
  const { organization } = useAuth();
  const [settings, setSettings] = useState<SettingsType | null>(null);
  const [offices, setOffices] = useState<Office[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'offices' | 'payment' | 'levels' | 'subjects' | 'discounts'>('offices');

  // Office modal
  const [officeModalOpen, setOfficeModalOpen] = useState(false);
  const [editingOffice, setEditingOffice] = useState<Office | null>(null);
  const [officeForm, setOfficeForm] = useState<OfficeInsert>({ name: '', address: '', phone: '', is_active: true });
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
  const [discounts, setDiscounts] = useState<Discount[]>([]);
  const [discountModalOpen, setDiscountModalOpen] = useState(false);
  const [editingDiscount, setEditingDiscount] = useState<Discount | null>(null);
  const [discountForm, setDiscountForm] = useState<DiscountInsert>({ name: '', description: '', type: 'amount', value: 0, is_active: true });
  const [savingDiscount, setSavingDiscount] = useState(false);
  const [discountError, setDiscountError] = useState<string | null>(null);

  const fetchAll = async () => {
    setLoading(true);
    const [settingsRes, officesRes, discountsRes] = await Promise.all([
      supabase.from('settings').select('*').eq('organization_id', organization?.id).maybeSingle(),
      supabase.from('offices').select('*').eq('organization_id', organization?.id).order('created_at', { ascending: false }),
      supabase.from('discounts').select('*').eq('organization_id', organization?.id).order('created_at', { ascending: false }),
    ]);
    setSettings(settingsRes.data as SettingsType | null);
    setOffices(officesRes.data ?? []);
    setDiscounts(discountsRes.data ?? []);
    setLoading(false);
  };

  useEffect(() => {
    fetchAll();
  }, []);

  // Office handlers
  const openAddOffice = () => {
    setEditingOffice(null);
    setOfficeForm({ name: '', address: '', phone: '', is_active: true });
    setError(null);
    setOfficeModalOpen(true);
  };

  const openEditOffice = (o: Office) => {
    setEditingOffice(o);
    setOfficeForm({ name: o.name, address: o.address ?? '', phone: o.phone ?? '', is_active: o.is_active });
    setError(null);
    setOfficeModalOpen(true);
  };

  const handleOfficeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSavingOffice(true);
    setError(null);
    const payload = { ...officeForm, address: officeForm.address || null, phone: officeForm.phone || null, organization_id: organization?.id };

    let updateError: string | null = null;

    if (editingOffice) {
      const { error } = await supabase.from('offices').update(payload).eq('id', editingOffice.id);
      if (error) {
        updateError = error.message;
        setError(error.message);
      } else await logAction({ entity_type: 'office', entity_id: editingOffice.id, entity_name: officeForm.name, action: 'updated', description: `Office "${officeForm.name}" updated` });
    } else {
      const { error } = await supabase.from('offices').insert(payload);
      if (error) {
        updateError = error.message;
        setError(error.message);
      } else await logAction({ entity_type: 'office', entity_id: null, entity_name: officeForm.name, action: 'created', description: `Office "${officeForm.name}" created` });
    }

    setSavingOffice(false);
    if (!updateError) {
      setOfficeModalOpen(false);
      fetchAll();
    }
  };

  const handleOfficeDelete = async (o: Office) => {
    if (!confirm(`Delete office "${o.name}"? Students and groups in this office will lose their office assignment.`)) return;
    await supabase.from('offices').delete().eq('id', o.id);
    await logAction({ entity_type: 'office', entity_id: o.id, entity_name: o.name, action: 'deleted', description: `Office "${o.name}" deleted` });
    fetchAll();
  };

  // Payment methods handlers
  const addMethod = () => {
    if (!newMethod.trim() || !settings) return;
    const methods = [...settings.payment_methods, newMethod.trim().toLowerCase()];
    setSavingMethods(true);
    supabase.from('settings').update({ payment_methods: methods, updated_at: new Date().toISOString() }).eq('organization_id', organization?.id).then(() => {
      setSettings({ ...settings, payment_methods: methods });
      setNewMethod('');
      setSavingMethods(false);
    });
  };

  const removeMethod = (m: string) => {
    if (!settings) return;
    const methods = settings.payment_methods.filter((x) => x !== m);
    supabase.from('settings').update({ payment_methods: methods, updated_at: new Date().toISOString() }).eq('organization_id', organization?.id).then(() => {
      setSettings({ ...settings, payment_methods: methods });
    });
  };

  // Group levels handlers
  const addLevel = () => {
    if (!newLevel.trim() || !settings) return;
    const levels = [...settings.group_levels, newLevel.trim().toLowerCase()];
    setSavingLevels(true);
    supabase.from('settings').update({ group_levels: levels, updated_at: new Date().toISOString() }).eq('organization_id', organization?.id).then(() => {
      setSettings({ ...settings, group_levels: levels });
      setNewLevel('');
      setSavingLevels(false);
    });
  };

  const removeLevel = (l: string) => {
    if (!settings) return;
    const levels = settings.group_levels.filter((x) => x !== l);
    supabase.from('settings').update({ group_levels: levels, updated_at: new Date().toISOString() }).eq('organization_id', organization?.id).then(() => {
      setSettings({ ...settings, group_levels: levels });
    });
  };

  // Subjects handlers
  const addSubject = () => {
    if (!newSubject.trim() || !settings) return;
    const subjects = [...settings.subjects, newSubject.trim()];
    setSavingSubjects(true);
    supabase.from('settings').update({ subjects, updated_at: new Date().toISOString() }).eq('organization_id', organization?.id).then(() => {
      setSettings({ ...settings, subjects });
      setNewSubject('');
      setSavingSubjects(false);
    });
  };

  const removeSubject = (s: string) => {
    if (!settings) return;
    const subjects = settings.subjects.filter((x) => x !== s);
    supabase.from('settings').update({ subjects, updated_at: new Date().toISOString() }).eq('organization_id', organization?.id).then(() => {
      setSettings({ ...settings, subjects });
    });
  };

  // Discount handlers
  const openAddDiscount = () => {
    setEditingDiscount(null);
    setDiscountForm({ name: '', description: '', type: 'amount', value: 0, is_active: true });
    setDiscountError(null);
    setDiscountModalOpen(true);
  };

  const openEditDiscount = (d: Discount) => {
    setEditingDiscount(d);
    setDiscountForm({ name: d.name, description: d.description ?? '', type: d.type, value: d.value, is_active: d.is_active });
    setDiscountError(null);
    setDiscountModalOpen(true);
  };

  const handleDiscountSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSavingDiscount(true);
    setDiscountError(null);
    const payload = { ...discountForm, description: discountForm.description || null, organization_id: organization?.id };
    let updateError: string | null = null;
    if (editingDiscount) {
      const { error } = await supabase.from('discounts').update(payload).eq('id', editingDiscount.id);
      if (error) {
        updateError = error.message;
        setDiscountError(error.message);
      } else await logAction({ entity_type: 'discount', entity_id: editingDiscount.id, entity_name: discountForm.name, action: 'updated', description: `Discount "${discountForm.name}" updated` });
    } else {
      const { error } = await supabase.from('discounts').insert(payload);
      if (error) {
        updateError = error.message;
        setDiscountError(error.message);
      } else await logAction({ entity_type: 'discount', entity_id: null, entity_name: discountForm.name, action: 'created', description: `Discount "${discountForm.name}" created` });
    }
    setSavingDiscount(false);
    if (!updateError) {
      setDiscountModalOpen(false);
      fetchAll();
    }
  };

  const handleDiscountDelete = async (d: Discount) => {
    if (!confirm(`Delete discount "${d.name}"? This will remove it from all students it's applied to.`)) return;
    await supabase.from('discounts').delete().eq('id', d.id);
    await logAction({ entity_type: 'discount', entity_id: d.id, entity_name: d.name, action: 'deleted', description: `Discount "${d.name}" deleted` });
    fetchAll();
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
                        {o.is_active ? <Badge status="active" /> : <Badge status="inactive" />}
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
            {settings?.payment_methods.map((m) => (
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
            {settings?.group_levels.map((l) => (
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
                        {d.is_active ? <Badge status="active" /> : <Badge status="inactive" />}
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
            <input type="checkbox" checked={officeForm.is_active} onChange={(e) => setOfficeForm({ ...officeForm, is_active: e.target.checked })} className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500" />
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
            <input type="checkbox" checked={discountForm.is_active} onChange={(e) => setDiscountForm({ ...discountForm, is_active: e.target.checked })} className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500" />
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
