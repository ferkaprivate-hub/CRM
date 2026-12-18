import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { discountsApi, officesApi, settingsApi } from '@/api/resources';
import { useDiscounts, useOffices, useRefresh, useSettings } from '@/queries/hooks';
import { FINANCE_KEYS, qk } from '@/queries/keys';
import { ApiError } from '@/api/http';
import { formatCurrency } from '@/lib/format';
import { PageHeader, Button, Modal, Input, Badge, Spinner, EmptyState } from '@/components/ui';
import { Building2, DoorOpen, Plus, Pencil, Trash2, CreditCard, BarChart3, X, Percent, Tag, BookMarked, CalendarRange, Clock, SlidersHorizontal, HandCoins, ClipboardCheck, Shapes } from 'lucide-react';
import type { Office, OfficeInsert, Discount, DiscountInsert } from '@/types/database';
import { useI18n } from '@/i18n';
import { labelOf } from '@/i18n/text';
import { useAuth } from '@/lib/auth';
import { SchoolYearsSettings } from '@/pages/school/SchoolYearsSettings';
import { SchoolTimetableSettings } from '@/pages/school/SchoolTimetableSettings';
import { SchoolLessonTypes } from '@/pages/school/SchoolLessonTypes';
import { RoomsSettings } from '@/pages/RoomsSettings';
import { BillingTypeSettings } from '@/components/BillingTypeSettings';
import { PaymentStopSettings } from '@/components/payment-stops/PaymentStopSettings';
import { SalaryTariffSettings } from '@/components/SalaryTariffSettings';
import { GradingCategorySettings } from '@/components/GradingCategorySettings';
import { LessonTypeSettings } from '@/components/LessonTypeSettings';
import { useCan } from '@/lib/permissions';
import { ask } from '@/lib/feedback';

/** Office names are flattened onto student and group rows. */
const OFFICE_KEYS = [qk.offices.all, qk.students.all, qk.courses.all, qk.staff.all];
/** A discount changes what every affected month bills, so money moves with it. */
const DISCOUNT_KEYS = [qk.discounts.all, ...FINANCE_KEYS];
const SETTINGS_KEYS = [qk.settings];

type SettingsTab =
  | 'offices' | 'rooms' | 'payment' | 'levels' | 'subjects' | 'discounts' | 'years' | 'lessonTimes' | 'lessonTypes' | 'features'
  | 'salaryTariffs' | 'gradingCategories';

export function Settings() {
  const can = useCan();
  const { t } = useI18n();
  const { organization } = useAuth();
  const isSchool = organization?.type === 'private_school';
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
  // The tab is in the address (`/settings/salaryTariffs`), so another screen can link to it.
  const navigate = useNavigate();
  const { tab: tabParam } = useParams<{ tab?: string }>();
  const setTab = (key: SettingsTab) => navigate(key === 'offices' ? '/settings' : `/settings/${key}`, { replace: true });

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
      setError(err instanceof ApiError ? err.message : t.settings.officeSaveFailed);
    } finally {
      setSavingOffice(false);
    }
  };

  const handleOfficeDelete = async (o: Office) => {
    if (!(await ask({ message: t.settings.confirmDeleteOffice(o.name), action: 'delete' }))) return;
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
        err instanceof ApiError ? err.message : t.settings.discountSaveFailed,
      );
    } finally {
      setSavingDiscount(false);
    }
  };

  const handleDiscountDelete = async (d: Discount) => {
    if (!(await ask({ message: t.settings.confirmDeleteDiscount(d.name), action: 'delete' }))) return;
    await discountsApi.remove(d.id);
    await refreshDiscounts();
  };

  if (loading) return <Spinner />;

  const tabs = [
    { key: 'offices' as const, label: t.settings.tabs.offices, icon: <Building2 size={16} /> },
    // Rooms sit next to offices because that is what they belong to, and
    // they are not school-only: a course centre books rooms too.
    { key: 'rooms' as const, label: t.settings.tabs.rooms, icon: <DoorOpen size={16} /> },
    { key: 'payment' as const, label: t.settings.tabs.payment, icon: <CreditCard size={16} /> },
    { key: 'levels' as const, label: t.settings.tabs.levels, icon: <BarChart3 size={16} /> },
    // What a centre's teachers grade and choose while taking attendance. A school has marks 1–5 in
    // its journal, and lesson types of its own further down.
    ...(!isSchool
      ? [
          { key: 'gradingCategories' as const, label: t.settings.tabs.gradingCategories, icon: <ClipboardCheck size={16} /> },
          { key: 'lessonTypes' as const, label: t.lessonTypes.title, icon: <Shapes size={16} /> },
        ]
      : []),
    { key: 'subjects' as const, label: t.settings.tabs.subjects, icon: <BookMarked size={16} /> },
    { key: 'discounts' as const, label: t.settings.tabs.discounts, icon: <Tag size={16} /> },
    // Private schools configure their academic year and school day here.
    ...(isSchool
      ? [
          { key: 'years' as const, label: t.settings.tabs.years, icon: <CalendarRange size={16} /> },
          { key: 'lessonTimes' as const, label: t.settings.tabs.lessonTimes, icon: <Clock size={16} /> },
          { key: 'lessonTypes' as const, label: t.settings.tabs.lessonTypes, icon: <Tag size={16} /> },
        ]
      : // A course centre's switches: Oylik or Kunlik, and stopping students who have not paid.
        [{ key: 'features' as const, label: t.settings.tabs.features, icon: <SlidersHorizontal size={16} /> }]),
    // Salaries are a course centre's, with their own permissions.
    ...(!isSchool && can('salaries.view')
      ? [{ key: 'salaryTariffs' as const, label: t.settings.tabs.salaryTariffs, icon: <HandCoins size={16} /> }]
      : []),
  ];
  // An address naming a tab this person does not have opens the first one.
  const tab: SettingsTab = tabs.find((item) => item.key === tabParam)?.key ?? 'offices';
  // Tabs with their own permissions sit outside the "change settings" fieldset.
  const ownPermission = tab === 'features' || tab === 'salaryTariffs';

  return (
    <div>
      <PageHeader title={t.settings.title} subtitle={t.settings.subtitle} />

      {/* Tabs. More of them than a phone is wide, so the row scrolls on its own
          instead of pushing the whole page sideways. */}
      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200">
        {tabs.map((item) => (
          <button
            key={item.key}
            onClick={() => setTab(item.key)}
            className={`flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition ${
              tab === item.key ? 'border-sky-600 text-sky-700' : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </div>

      {/* Without "change settings" every tab is shown but nothing in it can be
          pressed: a disabled fieldset turns off every input and button inside. */}
      {!can('settings.update') && !ownPermission && (
        <p className="mb-4 rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-600">{t.permissions.viewOnly}</p>
      )}
      <fieldset disabled={!can('settings.update')} className="m-0 min-w-0 border-0 p-0">
        {/* Offices tab */}
        {tab === 'offices' && (
          <div>
            <div className="mb-3 flex justify-end">
              <Button size="sm" onClick={openAddOffice}><Plus size={16} /> {t.settings.addOffice}</Button>
            </div>
            {offices.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
                <EmptyState icon={<Building2 size={32} />} title={t.settings.noOfficesTitle} description={t.settings.noOfficesBody} />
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
                        <button onClick={() => openEditOffice(o)} title={t.common.edit} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600"><Pencil size={16} /></button>
                        <button onClick={() => handleOfficeDelete(o)} title={t.common.delete} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600"><Trash2 size={16} /></button>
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
              <h3 className="text-base font-semibold">{t.settings.tabs.payment}</h3>
            </div>
            <p className="mt-1 text-sm text-slate-500">{t.settings.paymentTypesBody}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {settings?.paymentMethods.map((m) => (
                <div key={m} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5">
                  <span className="text-sm font-medium capitalize text-slate-700">{labelOf(t.paymentMethods, m)}</span>
                  <button onClick={() => removeMethod(m)} className="text-slate-400 transition hover:text-rose-500"><X size={14} /></button>
                </div>
              ))}
            </div>
            <div className="mt-4 flex gap-2">
              <Input placeholder={t.settings.addPaymentType} value={newMethod} onChange={(e) => setNewMethod(e.target.value)} />
              <Button onClick={addMethod} disabled={savingMethods || !newMethod.trim()}><Plus size={16} /></Button>
            </div>
          </div>
        )}

        {/* Group levels tab */}
        {tab === 'levels' && (
          <div className="max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center gap-2 text-slate-700">
              <BarChart3 size={20} className="text-sky-600" />
              <h3 className="text-base font-semibold">{t.settings.tabs.levels}</h3>
            </div>
            <p className="mt-1 text-sm text-slate-500">{t.settings.levelsBody}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {settings?.groupLevels.map((l) => (
                <div key={l} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5">
                  <span className="text-sm font-medium capitalize text-slate-700">{labelOf(t.status, l)}</span>
                  <button onClick={() => removeLevel(l)} className="text-slate-400 transition hover:text-rose-500"><X size={14} /></button>
                </div>
              ))}
            </div>
            <div className="mt-4 flex gap-2">
              <Input placeholder={t.settings.addLevel} value={newLevel} onChange={(e) => setNewLevel(e.target.value)} />
              <Button onClick={addLevel} disabled={savingLevels || !newLevel.trim()}><Plus size={16} /></Button>
            </div>
          </div>
        )}

        {/* Subjects tab */}
        {tab === 'subjects' && (
          <div className="max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center gap-2 text-slate-700">
              <BookMarked size={20} className="text-sky-600" />
              <h3 className="text-base font-semibold">{t.settings.tabs.subjects}</h3>
            </div>
            <p className="mt-1 text-sm text-slate-500">{t.settings.subjectsBody}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {settings?.subjects.map((s) => (
                <div key={s} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5">
                  <span className="text-sm font-medium text-slate-700">{s}</span>
                  <button onClick={() => removeSubject(s)} className="text-slate-400 transition hover:text-rose-500"><X size={14} /></button>
                </div>
              ))}
            </div>
            <div className="mt-4 flex gap-2">
              <Input placeholder={t.settings.addSubject} value={newSubject} onChange={(e) => setNewSubject(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addSubject(); } }} />
              <Button onClick={addSubject} disabled={savingSubjects || !newSubject.trim()}><Plus size={16} /></Button>
            </div>
          </div>
        )}

        {/* Discounts tab */}
        {tab === 'discounts' && (
          <div>
            <div className="mb-3 flex justify-end">
              <Button size="sm" onClick={openAddDiscount}><Plus size={16} /> {t.settings.addDiscount}</Button>
            </div>
            {discounts.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
                <EmptyState icon={<Tag size={32} />} title={t.settings.noDiscountsTitle} description={t.settings.noDiscountsBody} />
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
                        <button onClick={() => openEditDiscount(d)} title={t.common.edit} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600"><Pencil size={16} /></button>
                        <button onClick={() => handleDiscountDelete(d)} title={t.common.delete} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600"><Trash2 size={16} /></button>
                      </div>
                    </div>
                    <div className="mt-4">
                      <span className="text-lg font-bold text-slate-900">
                        {d.type === 'percent' ? `${d.value}%` : formatCurrency(d.value)}
                      </span>
                      <span className="ml-2 text-sm text-slate-500">{d.type === 'percent' ? t.settings.ofMonthlyFee : t.settings.offPerMonth}</span>
                    </div>
                    {d.description && <p className="mt-2 text-sm text-slate-500">{d.description}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'gradingCategories' && <GradingCategorySettings />}
        {tab === 'rooms' && <RoomsSettings />}
        {tab === 'years' && <SchoolYearsSettings />}
        {tab === 'lessonTimes' && <SchoolTimetableSettings />}
        {tab === 'lessonTypes' && (isSchool ? <SchoolLessonTypes /> : <LessonTypeSettings />)}
      </fieldset>
      {/* Their own permissions, so they sit outside the "change settings" fieldset. */}
      {tab === 'features' && (
        <div className="space-y-6">
          <BillingTypeSettings />
          <PaymentStopSettings />
        </div>
      )}
      {tab === 'salaryTariffs' && <SalaryTariffSettings />}

      {/* Office Modal */}
      <Modal open={officeModalOpen} onClose={() => setOfficeModalOpen(false)} title={editingOffice ? t.settings.editOffice : t.settings.addOffice} size="sm">
        <form onSubmit={handleOfficeSubmit} className="space-y-4">
          <Input label={`${t.settings.officeName} *`} required value={officeForm.name} onChange={(e) => setOfficeForm({ ...officeForm, name: e.target.value })} />
          <Input label={t.common.address} value={officeForm.address ?? ''} onChange={(e) => setOfficeForm({ ...officeForm, address: e.target.value })} />
          <Input label={t.common.phone} value={officeForm.phone ?? ''} onChange={(e) => setOfficeForm({ ...officeForm, phone: e.target.value })} />
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
            <input type="checkbox" checked={officeForm.isActive} onChange={(e) => setOfficeForm({ ...officeForm, isActive: e.target.checked })} className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500" />
            {t.settings.officeActive}
          </label>
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setOfficeModalOpen(false)}>{t.common.cancel}</Button>
            <Button type="submit" disabled={savingOffice}>{savingOffice ? t.common.saving : editingOffice ? t.common.saveChanges : t.settings.addOffice}</Button>
          </div>
        </form>
      </Modal>

      {/* Discount Modal */}
      <Modal open={discountModalOpen} onClose={() => setDiscountModalOpen(false)} title={editingDiscount ? t.settings.editDiscount : t.settings.addDiscount} size="sm">
        <form onSubmit={handleDiscountSubmit} className="space-y-4">
          <Input label={`${t.settings.discountName} *`} required value={discountForm.name} onChange={(e) => setDiscountForm({ ...discountForm, name: e.target.value })} />
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">{t.settings.discountType} *</label>
            <div className="flex gap-2">
              <button type="button" onClick={() => setDiscountForm({ ...discountForm, type: 'amount' })} className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium transition ${discountForm.type === 'amount' ? 'border-sky-500 bg-sky-50 text-sky-700' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}>{t.settings.fixedAmount}</button>
              <button type="button" onClick={() => setDiscountForm({ ...discountForm, type: 'percent' })} className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium transition ${discountForm.type === 'percent' ? 'border-sky-500 bg-sky-50 text-sky-700' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}>{t.settings.percentage}</button>
            </div>
          </div>
          <Input label={`${discountForm.type === 'percent' ? t.settings.percentageValue : t.common.amountCurrency} *`} type="number" step="1" min={0} required value={discountForm.value || ''} onChange={(e) => setDiscountForm({ ...discountForm, value: parseFloat(e.target.value) || 0 })} />
          <Input label={t.common.description} value={discountForm.description ?? ''} onChange={(e) => setDiscountForm({ ...discountForm, description: e.target.value })} />
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
            <input type="checkbox" checked={discountForm.isActive} onChange={(e) => setDiscountForm({ ...discountForm, isActive: e.target.checked })} className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500" />
            {t.settings.discountActive}
          </label>
          {discountError && <p className="text-sm text-rose-600">{discountError}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setDiscountModalOpen(false)}>{t.common.cancel}</Button>
            <Button type="submit" disabled={savingDiscount}>{savingDiscount ? t.common.saving : editingDiscount ? t.common.saveChanges : t.settings.addDiscount}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
