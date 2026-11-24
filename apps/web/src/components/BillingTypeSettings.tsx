import { type ReactNode, useState } from 'react';
import { CalendarCheck, CalendarDays, Check } from 'lucide-react';
import type { BillingType, BillingTypePreviewDto } from '@edu/contracts';
import { settingsApi } from '@/api/resources';
import { ApiError } from '@/api/http';
import { useRefresh, useSettings } from '@/queries/hooks';
import { ATTENDANCE_KEYS, qk } from '@/queries/keys';
import { Button, Modal } from '@/components/ui';
import { useI18n } from '@/i18n';
import { useCan } from '@/lib/permissions';

/**
 * A switch moves every student's recorded months, the groups' lesson-day marks
 * and every register's To'lanadi / To'lanmaydi, so everything money and lessons
 * touch is refreshed, plus the settings themselves.
 */
const BILLING_KEYS = [...ATTENDANCE_KEYS, qk.settings];

/**
 * Settings → Funksiyalar: Oylik or Kunlik for the whole course centre.
 *
 * Its own permission (`settings.billing`), apart from the rest of Settings,
 * because a switch works every recorded month out again. Before confirming, the
 * server counts what would change, so nobody switches blind.
 */
export function BillingTypeSettings() {
  const { t } = useI18n();
  const can = useCan();
  const mayChange = can('settings.billing');
  const { data: settings } = useSettings();
  const refresh = useRefresh(BILLING_KEYS);
  const current: BillingType = settings?.billingType ?? 'monthly';

  const [target, setTarget] = useState<BillingType | null>(null);
  const [preview, setPreview] = useState<BillingTypePreviewDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const options: { type: BillingType; name: string; hint: string; icon: ReactNode }[] = [
    { type: 'monthly', name: t.groups.billingMonthly, hint: t.groups.billingMonthlyHint, icon: <CalendarDays size={20} /> },
    { type: 'daily', name: t.groups.billingDaily, hint: t.groups.billingDailyHint, icon: <CalendarCheck size={20} /> },
  ];
  const nameOf = (type: BillingType) => options.find((o) => o.type === type)?.name ?? type;

  const ask = async (type: BillingType) => {
    setTarget(type);
    setPreview(null);
    setError(null);
    try {
      setPreview(await settingsApi.billingPreview(type));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.settings.billing.failed);
    }
  };

  const confirm = async () => {
    if (!target) return;
    setSaving(true);
    setError(null);
    try {
      await settingsApi.setBillingType(target);
      await refresh();
      setTarget(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.settings.billing.failed);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <h3 className="text-base font-semibold text-slate-900">{t.settings.billing.title}</h3>
      <p className="mt-1 text-sm text-slate-500">{t.settings.billing.body}</p>

      <div role="radiogroup" aria-label={t.settings.billing.title} className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2">
        {options.map((option) => {
          const active = option.type === current;
          return (
            <div
              key={option.type}
              role="radio"
              aria-checked={active}
              aria-label={option.name}
              className={`flex flex-col rounded-xl border p-4 ${
                active ? 'border-sky-300 bg-sky-50' : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-center gap-3">
                <span className={`rounded-lg p-2 ${active ? 'bg-sky-600 text-white' : 'bg-slate-100 text-slate-500'}`}>
                  {option.icon}
                </span>
                <p className="font-semibold text-slate-900">{option.name}</p>
                {active && (
                  <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-medium text-sky-700">
                    <Check size={12} /> {t.settings.billing.current}
                  </span>
                )}
              </div>
              <p className="mt-3 flex-1 text-sm text-slate-600">{option.hint}</p>
              {!active && mayChange && (
                <div className="mt-4">
                  <Button variant="secondary" size="sm" onClick={() => void ask(option.type)}>
                    {t.settings.billing.choose}
                  </Button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <p className="mt-4 text-xs text-slate-500">{t.settings.billing.daysNote}</p>
      {!mayChange && (
        <p className="mt-3 rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-600">{t.settings.billing.readOnly}</p>
      )}

      <Modal
        open={target !== null}
        onClose={() => !saving && setTarget(null)}
        title={target ? t.settings.billing.confirmTitle(nameOf(target)) : ''}
        size="sm"
      >
        <div className="space-y-4">
          {!preview && !error && <p className="text-sm text-slate-500">{t.settings.billing.counting}</p>}
          {preview && (
            <p className="text-sm text-slate-700">
              {preview.months > 0
                ? t.settings.billing.confirmBody(preview.months, preview.students)
                : t.settings.billing.confirmNone}
            </p>
          )}
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setTarget(null)} disabled={saving}>
              {t.common.cancel}
            </Button>
            <Button onClick={() => void confirm()} disabled={saving || !preview}>
              {saving ? t.settings.billing.switching : t.settings.billing.confirm}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
