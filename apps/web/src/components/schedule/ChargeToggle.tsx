import { useI18n } from '@/i18n';

/**
 * To'lanadi / To'lanmaydi on a missed lesson in a Kunlik group. Staff switch
 * it; a teacher account sees what it is.
 */
export function ChargeToggle({
  charged,
  editable,
  busy = false,
  onChange,
}: {
  charged: boolean;
  editable: boolean;
  busy?: boolean;
  onChange?: (charged: boolean) => void;
}) {
  const { t } = useI18n();
  if (!editable) {
    return (
      <span
        title={charged ? t.schedules.charge.chargedHint : t.schedules.charge.unchargedHint}
        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${
          charged ? 'bg-slate-50 text-slate-600 ring-slate-200' : 'bg-violet-50 text-violet-700 ring-violet-200'
        }`}
      >
        {charged ? t.schedules.charge.charged : t.schedules.charge.uncharged}
      </span>
    );
  }
  return (
    <div role="group" aria-label={t.schedules.charge.label} className="inline-flex rounded-lg border border-slate-200 p-0.5">
      {[true, false].map((value) => (
        <button
          key={String(value)}
          type="button"
          disabled={busy}
          aria-pressed={charged === value}
          title={value ? t.schedules.charge.chargedHint : t.schedules.charge.unchargedHint}
          onClick={() => charged !== value && onChange?.(value)}
          className={`rounded-md px-2 py-1 text-xs font-medium transition disabled:opacity-60 ${
            charged === value
              ? value
                ? 'bg-slate-700 text-white'
                : 'bg-violet-600 text-white'
              : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          {value ? t.schedules.charge.charged : t.schedules.charge.uncharged}
        </button>
      ))}
    </div>
  );
}
