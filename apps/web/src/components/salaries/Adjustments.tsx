import { useEffect, useState, type FormEvent } from 'react';
import { Ban } from 'lucide-react';
import { ATTENDANCE_CLOSES_AT, type SalaryAdjustmentDto, type SalaryAdjustmentKind, type SkippedLessonDto } from '@edu/contracts';
import { salariesApi } from '@/api/salaries';
import { ApiError } from '@/api/http';
import { Button, Input, Modal, Textarea } from '@/components/ui';
import { useI18n } from '@/i18n';
import { labelOf } from '@/i18n/text';
import { formatCurrency, formatDate, formatDateTime, formatMonth } from '@/lib/format';
import { useCan } from '@/lib/permissions';
import { signed, type PayPartsRow } from '@/lib/salaryParts';
import { useRefresh } from '@/queries/hooks';
import { SALARY_KEYS } from '@/queries/keys';

/**
 * KPI and penalties (course centres): the pieces the teacher's tab, a month's
 * breakdown and the Salaries page share. The month's pay is salary + KPI −
 * penalties, worked out by the server; nothing here adds anything up.
 */

/**
 * What a month's total is made of, under it. Nothing in a month with no KPI or
 * penalty. Only the sums keep to one line, so a table's column stays narrow.
 */
export function PayParts({ row, className = '' }: { row: PayPartsRow; className?: string }) {
  const { t } = useI18n();
  if (row.kpi === 0 && row.penalties === 0) return null;
  return (
    <div className={`mt-1 space-y-0.5 text-xs font-normal text-slate-500 ${className}`}>
      <p>
        {t.salaries.adjustments.salary}:{' '}
        <span className="whitespace-nowrap">{row.salary === null ? '—' : formatCurrency(row.salary)}</span>
      </p>
      {row.kpi > 0 && (
        <p className="text-emerald-700">
          {t.salaries.adjustments.kinds.kpi}: <span className="whitespace-nowrap">{signed('kpi', row.kpi)}</span>
        </p>
      )}
      {row.penalties > 0 && (
        <p className="text-rose-700">
          {t.salaries.adjustments.penalties}: <span className="whitespace-nowrap">{signed('penalty', row.penalties)}</span>
        </p>
      )}
    </div>
  );
}

/**
 * Every KPI and penalty of a month, with Cancel for whoever may pay. A
 * cancelled one stays, struck through, with who cancelled it and why.
 */
export function AdjustmentList({ adjustments }: { adjustments: SalaryAdjustmentDto[] }) {
  const { t } = useI18n();
  const can = useCan();
  const [cancelling, setCancelling] = useState<SalaryAdjustmentDto | null>(null);
  return (
    <>
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
        {adjustments.map((a) => {
          const cancelled = a.cancelledAt !== null;
          const tone = a.kind === 'kpi' ? 'text-emerald-700' : 'text-rose-700';
          return (
            <li key={a.id} className="flex items-start justify-between gap-2 px-4 py-2.5">
              <div className={`min-w-0 ${cancelled ? 'text-slate-400' : ''}`}>
                <p className={`text-sm font-medium ${cancelled ? 'line-through' : 'text-slate-900'}`}>
                  {labelOf(t.salaries.adjustments.kinds, a.kind)}{' '}
                  <span className={`whitespace-nowrap ${cancelled ? '' : tone}`}>{signed(a.kind, a.amount)}</span>
                </p>
                <p className={`break-words text-sm ${cancelled ? '' : 'text-slate-600'}`}>{a.reason}</p>
                {a.lesson && (
                  <p className={`text-xs ${cancelled ? '' : 'text-slate-500'}`}>
                    {formatDate(a.lesson.date)}, {a.lesson.startTime}–{a.lesson.endTime} · {a.lesson.courseName}
                  </p>
                )}
                <p className="text-xs text-slate-400">
                  {formatDate(a.createdAt)}
                  {a.givenByName && ` · ${t.salaries.adjustments.givenBy}: ${a.givenByName}`}
                </p>
                {cancelled && (
                  <p className="text-xs text-rose-600">
                    {t.salaries.adjustments.cancelled} {formatDateTime(a.cancelledAt)}
                    {a.cancelledByName && ` · ${a.cancelledByName}`}
                    {a.cancelReason && ` · ${a.cancelReason}`}
                  </p>
                )}
              </div>
              {!cancelled && can('salaries.pay') && (
                <button
                  onClick={() => setCancelling(a)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-rose-600 transition hover:bg-rose-50"
                >
                  <Ban size={12} /> {t.salaries.cancel}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <CancelAdjustmentModal adjustment={cancelling} onClose={() => setCancelling(null)} />
    </>
  );
}

/** What is being given: a KPI, a penalty, or a penalty for one skipped lesson. */
export interface Giving {
  kind: SalaryAdjustmentKind;
  lesson: SkippedLessonDto | null;
}

/** A sum and a reason, both required. For a skipped lesson the reason is filled in. Errors stay in the form. */
export function GiveAdjustmentModal({
  giving,
  onClose,
  teacherId,
  teacherName,
  month,
}: {
  giving: Giving | null;
  onClose: () => void;
  teacherId: string;
  teacherName: string;
  month: string;
}) {
  const { t } = useI18n();
  const refresh = useRefresh(SALARY_KEYS);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const suggested = t.salaries.adjustments.skippedReason(ATTENDANCE_CLOSES_AT);

  useEffect(() => {
    setAmount('');
    setReason(giving?.lesson ? suggested : '');
    setError(null);
  }, [giving, suggested]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!giving) return;
    setSaving(true);
    setError(null);
    try {
      await salariesApi.giveAdjustment(teacherId, {
        kind: giving.kind,
        month,
        amount: Number(amount),
        reason: reason.trim(),
        skippedLessonId: giving.lesson?.id ?? null,
      });
      onClose();
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.salaries.adjustments.giveFailed);
    } finally {
      setSaving(false);
    }
  };

  const kind = giving?.kind ?? 'kpi';
  return (
    <Modal
      open={giving !== null}
      onClose={onClose}
      title={t.salaries.adjustments.title(labelOf(t.salaries.adjustments.kinds, kind), formatMonth(month))}
      subtitle={teacherName}
      size="sm"
    >
      <form onSubmit={submit} className="space-y-4">
        {giving?.lesson && (
          <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
            {formatDate(giving.lesson.date)}, {giving.lesson.startTime}–{giving.lesson.endTime} · {giving.lesson.courseName}
          </p>
        )}
        <Input
          label={`${t.common.amountCurrency} *`}
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          required
          autoFocus
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
        <Textarea
          label={`${t.salaries.adjustments.reason} *`}
          rows={3}
          maxLength={500}
          required
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <p className="text-xs text-slate-500">{t.salaries.adjustments.reasonHint}</p>
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <div className="flex justify-end gap-3 pt-1">
          <Button type="button" variant="secondary" onClick={onClose}>{t.common.cancel}</Button>
          <Button type="submit" disabled={saving}>
            {saving ? t.common.saving : kind === 'kpi' ? t.salaries.adjustments.giveKpi : t.salaries.adjustments.givePenalty}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** A mistake is cancelled, with a reason if there is one, and kept. This window is the "are you sure". */
function CancelAdjustmentModal({ adjustment, onClose }: { adjustment: SalaryAdjustmentDto | null; onClose: () => void }) {
  const { t } = useI18n();
  const refresh = useRefresh(SALARY_KEYS);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setReason('');
    setError(null);
  }, [adjustment]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!adjustment) return;
    setSaving(true);
    setError(null);
    try {
      await salariesApi.cancelAdjustment(adjustment.id, { reason: reason.trim() || null });
      onClose();
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.salaries.adjustments.cancelFailed);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={adjustment !== null} onClose={onClose} title={labelOf(t.salaries.adjustments.cancelTitle, adjustment?.kind)} size="sm">
      <form onSubmit={submit} className="space-y-4">
        {adjustment && (
          <p className="text-sm text-slate-600">{t.salaries.adjustments.cancelBody(signed(adjustment.kind, adjustment.amount))}</p>
        )}
        <Input label={t.salaries.cancelReason} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <div className="flex justify-end gap-3 pt-1">
          <Button type="button" variant="secondary" onClick={onClose}>{t.salaries.keep}</Button>
          <Button type="submit" variant="danger" disabled={saving}>
            {saving ? t.common.saving : labelOf(t.salaries.adjustments.cancelConfirm, adjustment?.kind)}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
