import { useState } from 'react';
import type { UpdatePaymentStopsSettingsInput } from '@edu/contracts';
import { settingsApi } from '@/api/resources';
import { ApiError } from '@/api/http';
import { Button, Modal, Select, Switch } from '@/components/ui';
import { useI18n } from '@/i18n';
import { formatDayMonth } from '@/lib/format';
import { useCan } from '@/lib/permissions';
import { usePaymentStopsSettings, useRefresh } from '@/queries/hooks';
import { ATTENDANCE_KEYS, qk } from '@/queries/keys';

/** Turning it off lets every stopped student back: groups, registers and tasks change with it. */
const STOPS_KEYS = [...ATTENDANCE_KEYS, qk.settings];

/**
 * Settings → Funksiyalar: whether a centre stops students with a late fee, and
 * who is given the tasks. Under the same permission as Oylik / Kunlik
 * (`settings.billing`); everyone else who opens Settings reads it.
 *
 * Turning it off asks first and says how many students it lets back, counted
 * again at that moment. Turning it on does nothing until the next stop day.
 */
export function PaymentStopSettings() {
  const { t } = useI18n();
  const can = useCan();
  const mayChange = can('settings.billing');
  const { data, refetch } = usePaymentStopsSettings();
  const refresh = useRefresh(STOPS_KEYS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** How many students turning it off would let back; null while nobody is asking. */
  const [asking, setAsking] = useState<number | null>(null);

  // Not answered yet, or a server from before this existed.
  if (!data) return null;

  const save = async (change: UpdatePaymentStopsSettingsInput) => {
    setBusy(true);
    setError(null);
    try {
      await settingsApi.setPaymentStops(change);
      await refresh();
      setAsking(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.paymentStops.settings.failed);
    } finally {
      setBusy(false);
    }
  };

  const flip = async (on: boolean) => {
    if (on) return save({ enabled: true });
    setBusy(true);
    setError(null);
    const fresh = await refetch();
    setBusy(false);
    setAsking(fresh.data?.openCases ?? data.openCases);
  };

  const { taskOwner } = data;
  // Whoever may not change this is sent nobody to choose from, only who it is now.
  const people = data.people.length > 0 ? data.people : taskOwner ? [taskOwner] : [];
  const words = t.paymentStops.settings;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <h3 className="text-base font-semibold text-slate-900">{words.title}</h3>
        <Switch checked={data.enabled} onChange={(on) => void flip(on)} label={words.title} disabled={!mayChange || busy} />
      </div>
      <p className="mt-1 max-w-2xl text-sm text-slate-500">{words.body}</p>

      <div className={`mt-5 max-w-sm ${data.enabled ? '' : 'opacity-50'}`}>
        <Select
          label={words.who}
          aria-label={words.who}
          value={taskOwner?.id ?? ''}
          disabled={!mayChange || busy || !data.enabled}
          // The director is "nobody picked", so the tasks follow whoever is the director.
          onChange={(e) => {
            const picked = people.find((p) => p.id === e.target.value);
            if (picked) void save({ assigneeId: picked.isDirector ? null : picked.id });
          }}
        >
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.isDirector ? words.director(p.fullName) : p.fullName}
            </option>
          ))}
        </Select>
      </div>

      {!data.enabled && <p className="mt-4 rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-600">{words.off}</p>}
      {data.enabled && data.nextStopOn && (
        <p className="mt-4 rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-700">{words.nextStop(formatDayMonth(data.nextStopOn))}</p>
      )}
      {error && asking === null && <p className="mt-3 text-sm text-rose-600">{error}</p>}
      {!mayChange && (
        <p className="mt-3 rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-600">{t.settings.billing.readOnly}</p>
      )}

      <Modal open={asking !== null} onClose={() => !busy && setAsking(null)} title={words.turnOffTitle} size="sm">
        <p className="text-sm text-slate-700">{asking ? words.turnOffSome(asking) : words.turnOffNone}</p>
        {error && <p className="mt-3 text-sm text-rose-600">{error}</p>}
        <div className="mt-5 flex justify-end gap-3">
          <Button variant="secondary" onClick={() => setAsking(null)} disabled={busy}>
            {t.common.cancel}
          </Button>
          <Button variant="danger" onClick={() => void save({ enabled: false })} disabled={busy}>
            {busy ? t.common.saving : words.turnOff}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
