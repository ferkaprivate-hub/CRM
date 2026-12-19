import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Ban, Wallet } from 'lucide-react';
import { currentDate } from '@edu/core';
import { SALARY_TYPES, type SalaryRowDto, type SalaryStatus, type SalaryTariffDto, type SalaryType } from '@edu/contracts';
import { salariesApi } from '@/api/salaries';
import { ApiError } from '@/api/http';
import { Badge, Button, Input, Modal, Select, Spinner, Textarea } from '@/components/ui';
import { useI18n } from '@/i18n';
import { labelOf } from '@/i18n/text';
import { formatCurrency, formatDate, formatDateTime, formatMonth } from '@/lib/format';
import { useCan } from '@/lib/permissions';
import { useRefresh, useSettings } from '@/queries/hooks';
import { SALARY_KEYS } from '@/queries/keys';
import { useSalaryDetail, useSalaryTariffs, useTeacherSalary } from '@/queries/salaries';
import { phoneCardLabels } from '@/lib/phoneCards';
import { isCapped } from '@/lib/salaryParts';
import { AdjustmentList, PayParts } from './Adjustments';

/**
 * The pieces of a teacher's salary that the Salaries page and the teacher's
 * own page both show, so there is one version of each: the status badge, the
 * "worked" line, a month's breakdown with its payouts, and the payout,
 * cancel and tariff dialogs.
 */

/** "Nothing to pay" reuses the payment status; the rest have their own labels. */
export function SalaryStatusBadge({ status }: { status: SalaryStatus }) {
  const { t } = useI18n();
  if (status === 'none') return <Badge status="free" />;
  return <Badge status={status} label={labelOf(t.status, status)} />;
}

/** "12 lessons", "87 students in 12 lessons", "15 of 30 days" — and lessons not counted. */
export function SalaryWorked({ row }: { row: SalaryRowDto }) {
  const { t } = useI18n();
  const main =
    row.salaryType === 'monthly' && row.daysWorked !== null && row.daysInMonth !== null
      ? t.salaries.days(row.daysWorked, row.daysInMonth)
      : row.salaryType === 'per_student'
        ? t.salaries.studentsInLessons(row.studentCount, row.lessonCount)
        : row.salaryType === 'per_lesson'
          ? t.salaries.lessons(row.lessonCount)
          : row.lessonCount > 0
            ? t.salaries.lessons(row.lessonCount)
            : '—';
  return (
    <div>
      <p className="text-sm text-slate-700">{main}</p>
      {row.unmarkedLessons > 0 && <p className="mt-0.5 text-xs text-slate-400">{t.salaries.unmarked(row.unmarkedLessons)}</p>}
    </div>
  );
}

/** "Per lesson · Standard" with the rate under it. */
export function SalaryTerms({ row }: { row: Pick<SalaryRowDto, 'salaryType' | 'tariffName' | 'rate'> }) {
  const { t } = useI18n();
  if (!row.salaryType) return <span className="text-sm text-slate-400">—</span>;
  return (
    <div>
      <p className="text-sm text-slate-700">
        {labelOf(t.salaries.types, row.salaryType)} · {row.tariffName}
      </p>
      {row.rate !== null && (
        <p className="mt-0.5 text-xs text-slate-400">
          {t.salaries.rate(formatCurrency(row.rate), labelOf(t.salaries.unit, row.salaryType))}
        </p>
      )}
    </div>
  );
}

/**
 * One teacher's month: terms, the lessons or days it was worked out from, the
 * KPI and penalties, and the payouts, with Record payout and Cancel for
 * whoever may pay.
 */
export function SalaryBreakdown({ teacherId, teacherName, month }: { teacherId: string; teacherName: string; month: string }) {
  const { t } = useI18n();
  const can = useCan();
  const { data, isLoading, error } = useSalaryDetail(teacherId, month);
  const [paying, setPaying] = useState(false);
  const [cancelling, setCancelling] = useState<{ id: string; amount: number } | null>(null);

  if (isLoading) return <Spinner />;
  if (error || !data) {
    return <p className="text-sm text-rose-600">{error instanceof ApiError ? error.message : t.salaries.saveFailed}</p>;
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Figure label={t.salaries.columns.total} value={data.total === null ? '—' : formatCurrency(data.total)}
          note={data.salary === null ? null : data.running ? (data.salaryType === 'monthly' ? t.salaries.wholeMonth : t.salaries.soFar) : null}>
          <PayParts row={data} />
        </Figure>
        <Figure label={t.salaries.columns.paid} value={formatCurrency(data.paid)} tone="emerald" />
        <Figure label={t.salaries.columns.owed} value={formatCurrency(data.owed)} tone="rose" />
        <div>
          <p className="text-xs text-slate-400">{t.salaries.columns.status}</p>
          <div className="mt-1.5"><SalaryStatusBadge status={data.status} /></div>
          {data.overpaid > 0 && <p className="mt-1 text-xs text-violet-700">{formatCurrency(data.overpaid)}</p>}
        </div>
      </div>

      <section>
        <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{t.salaries.terms}</h4>
        {data.salaryType ? <SalaryTerms row={data} /> : <p className="text-sm text-slate-500">{t.salaries.noTariffThisMonth}</p>}
      </section>

      {data.salaryType === 'monthly' ? (
        <section>
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{t.salaries.daysWorked}</h4>
          <SalaryWorked row={data} />
          {data.workPeriods.length > 0 && (
            <ul className="mt-2 space-y-0.5 text-xs text-slate-500">
              {data.workPeriods.map((p) => (
                <li key={p.startedOn}>
                  {p.endedOn ? t.teachers.detail.period(formatDate(p.startedOn), formatDate(p.endedOn)) : t.teachers.detail.periodOpen(formatDate(p.startedOn))}
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <section>
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{t.salaries.lessonsTitle}</h4>
          {data.unmarkedLessons > 0 && <p className="mb-2 text-xs text-slate-400">{t.salaries.unmarked(data.unmarkedLessons)}</p>}
          {data.lessons.length === 0 ? (
            <p className="text-sm text-slate-500">{t.salaries.noLessons}</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-sm phone-cards" style={phoneCardLabels([t.common.date, t.common.group, t.salaries.came, t.common.amount])}>
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-2">{t.common.date}</th>
                    <th className="px-4 py-2">{t.common.group}</th>
                    <th className="px-4 py-2 text-right">{t.salaries.came}</th>
                    <th className="px-4 py-2 text-right">{t.common.amount}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.lessons.map((l) => (
                    <tr key={l.lessonId}>
                      <td className="px-4 py-2 text-slate-600">{formatDate(l.date)} · {l.startTime}</td>
                      <td className="px-4 py-2">
                        <Link to={`/groups/${l.courseId}`} className="text-sky-700 hover:underline">{l.courseName}</Link>
                      </td>
                      <td className="px-4 py-2 text-right text-slate-600">{l.came}</td>
                      <td className="px-4 py-2 text-right font-medium text-slate-900">{formatCurrency(l.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {data.adjustments.length > 0 && (
        <section>
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{t.teachers.detail.tabs.adjustments}</h4>
          {isCapped(data) && <p className="mb-2 text-xs text-slate-500">{t.salaries.adjustments.capped}</p>}
          <AdjustmentList adjustments={data.adjustments} />
        </section>
      )}

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t.salaries.payouts}</h4>
          {can('salaries.pay') && data.total !== null && (
            <Button size="sm" onClick={() => setPaying(true)} disabled={!(data.owed > 0)}>
              <Wallet size={14} /> {t.salaries.recordPayout}
            </Button>
          )}
        </div>
        {data.payouts.length === 0 ? (
          <p className="text-sm text-slate-500">{t.salaries.noPayouts}</p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {data.payouts.map((p) => {
              const cancelled = p.cancelledAt !== null;
              return (
                <li key={p.id} className="flex flex-wrap items-start justify-between gap-2 px-4 py-2.5">
                  <div className={cancelled ? 'text-slate-400' : ''}>
                    <p className={`text-sm font-medium ${cancelled ? 'line-through' : 'text-slate-900'}`}>
                      {formatCurrency(p.amount)}
                      <span className="ml-2 font-normal text-slate-500">
                        {formatDate(p.paidOn)}
                        {p.paymentMethod && ` · ${labelOf(t.paymentMethods, p.paymentMethod)}`}
                      </span>
                    </p>
                    <p className="text-xs text-slate-400">
                      {p.recordedByName && `${t.salaries.recordedBy}: ${p.recordedByName}`}
                      {p.notes && ` · ${p.notes}`}
                    </p>
                    {cancelled && (
                      <p className="text-xs text-rose-600">
                        {t.salaries.cancelled} {formatDateTime(p.cancelledAt)}
                        {p.cancelledByName && ` · ${p.cancelledByName}`}
                        {p.cancelReason && ` · ${p.cancelReason}`}
                      </p>
                    )}
                  </div>
                  {!cancelled && can('salaries.pay') && (
                    <button
                      onClick={() => setCancelling({ id: p.id, amount: p.amount })}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-rose-600 transition hover:bg-rose-50"
                    >
                      <Ban size={12} /> {t.salaries.cancel}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <PayoutModal
        open={paying}
        onClose={() => setPaying(false)}
        teacherId={teacherId}
        teacherName={teacherName}
        month={month}
        owed={data.owed}
        today={data.today}
      />
      <CancelPayoutModal payout={cancelling} onClose={() => setCancelling(null)} />
    </div>
  );
}

function Figure({
  label,
  value,
  note,
  tone,
  children,
}: {
  label: string;
  value: string;
  note?: string | null;
  tone?: 'emerald' | 'rose';
  children?: ReactNode;
}) {
  const color = tone === 'emerald' ? 'text-emerald-600' : tone === 'rose' ? 'text-rose-600' : 'text-slate-900';
  return (
    <div>
      <p className="text-xs text-slate-400">{label}</p>
      <p className={`mt-1 text-lg font-bold ${color}`}>{value}</p>
      {note && <p className="text-xs text-slate-400">{note}</p>}
      {children}
    </div>
  );
}

/** Pay a month in full or in part. The amount starts at what is owed; errors stay in the form. */
export function PayoutModal({
  open,
  onClose,
  teacherId,
  teacherName,
  month,
  owed,
  today,
}: {
  open: boolean;
  onClose: () => void;
  teacherId: string;
  teacherName: string;
  month: string;
  owed: number;
  today: string;
}) {
  const { t } = useI18n();
  const { data: settings } = useSettings();
  const refresh = useRefresh(SALARY_KEYS);
  const [amount, setAmount] = useState('');
  const [paidOn, setPaidOn] = useState(today);
  const [method, setMethod] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setAmount(owed > 0 ? String(owed) : '');
    setPaidOn(today);
    setMethod('');
    setNotes('');
    setError(null);
  }, [open, owed, today]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await salariesApi.recordPayout(teacherId, {
        month,
        amount: Number(amount),
        paidOn,
        paymentMethod: method || null,
        notes: notes.trim() || null,
      });
      onClose();
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.salaries.payoutFailed);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t.salaries.payoutTitle(teacherName, formatMonth(month))} size="sm">
      <form onSubmit={submit} className="space-y-4">
        <Input
          label={`${t.common.amountCurrency} *`}
          type="number"
          min={0}
          step="0.01"
          required
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          hint={t.salaries.owedHint(formatCurrency(owed))}
        />
        <Input label={t.salaries.paidOn} type="date" required max={today} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
        <Select label={t.common.paymentMethod} value={method} onChange={(e) => setMethod(e.target.value)}>
          <option value="">{t.common.notSpecified}</option>
          {(settings?.paymentMethods ?? []).map((m) => (
            <option key={m} value={m}>{labelOf(t.paymentMethods, m)}</option>
          ))}
        </Select>
        <Textarea label={t.common.notes} rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <div className="flex justify-end gap-3 pt-1">
          <Button type="button" variant="secondary" onClick={onClose}>{t.common.cancel}</Button>
          <Button type="submit" disabled={saving}>{saving ? t.common.saving : t.salaries.recordPayout}</Button>
        </div>
      </form>
    </Modal>
  );
}

/** A wrong payout is cancelled with a reason and kept, struck through. */
export function CancelPayoutModal({ payout, onClose }: { payout: { id: string; amount: number } | null; onClose: () => void }) {
  const { t } = useI18n();
  const refresh = useRefresh(SALARY_KEYS);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setReason('');
    setError(null);
  }, [payout]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!payout) return;
    setSaving(true);
    setError(null);
    try {
      await salariesApi.cancelPayout(payout.id, { reason: reason.trim() || null });
      onClose();
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.salaries.cancelFailed);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={payout !== null} onClose={onClose} title={t.salaries.cancelTitle} size="sm">
      <form onSubmit={submit} className="space-y-4">
        {payout && <p className="text-sm text-slate-600">{t.salaries.cancelBody(formatCurrency(payout.amount))}</p>}
        <Input label={t.salaries.cancelReason} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <div className="flex justify-end gap-3 pt-1">
          <Button type="button" variant="secondary" onClick={onClose}>{t.salaries.keep}</Button>
          <Button type="submit" variant="danger" disabled={saving}>{saving ? t.common.saving : t.salaries.cancelConfirm}</Button>
        </div>
      </form>
    </Modal>
  );
}

/**
 * Type, then a tariff of that type. Used by the teacher add window and the
 * Change dialog. `tariffId` null means none.
 */
export function TariffPicker({
  tariffs,
  tariffId,
  onChange,
  disabled,
}: {
  tariffs: SalaryTariffDto[];
  tariffId: string | null;
  onChange: (tariffId: string | null) => void;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const can = useCan();
  const chosen = tariffs.find((x) => x.id === tariffId) ?? null;
  const [type, setType] = useState<SalaryType | ''>(chosen?.type ?? '');
  useEffect(() => {
    if (chosen) setType(chosen.type);
  }, [chosen]);
  const ofType = tariffs.filter((x) => x.type === type);

  if (tariffs.length === 0) {
    return (
      <p className="text-sm text-slate-500">
        {t.salaries.noTariffsYet}{' '}
        {can('settings.view') && (
          <Link to="/settings/salaryTariffs" className="font-medium text-sky-700 hover:underline">{t.salaries.goToTariffs}</Link>
        )}
      </p>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Select
        label={t.common.type}
        value={type}
        disabled={disabled}
        onChange={(e) => {
          const next = e.target.value as SalaryType | '';
          setType(next);
          const only = tariffs.filter((x) => x.type === next);
          onChange(only.length === 1 ? only[0].id : null);
        }}
      >
        <option value="">{t.salaries.noneOption}</option>
        {SALARY_TYPES.map((ty) => (
          <option key={ty} value={ty}>{labelOf(t.salaries.types, ty)}</option>
        ))}
      </Select>
      {type && (
        ofType.length === 0 ? (
          <p className="self-end pb-2.5 text-sm text-slate-500">{t.salaries.noTariffsOfType}</p>
        ) : (
          <Select label={t.salaries.tariff} value={tariffId ?? ''} disabled={disabled} required onChange={(e) => onChange(e.target.value || null)}>
            <option value="" disabled>{t.salaries.chooseTariff}</option>
            {ofType.map((x) => (
              <option key={x.id} value={x.id}>{t.salaries.tariffOption(x.name, formatCurrency(x.amount))}</option>
            ))}
          </Select>
        )
      )}
    </div>
  );
}

/**
 * Put a teacher on a tariff (or none) from this month. Says what earlier
 * months keep, because a change never reaches back.
 */
export function SetTariffModal({
  open,
  onClose,
  teacherId,
  teacherName,
}: {
  open: boolean;
  onClose: () => void;
  teacherId: string;
  teacherName: string;
}) {
  const { t } = useI18n();
  const refresh = useRefresh(SALARY_KEYS);
  const { data: tariffs = [], isLoading } = useSalaryTariffs(open);
  const { data: salary } = useTeacherSalary(teacherId, open);
  const [tariffId, setTariffId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTariffId(salary?.current?.tariffId ?? null);
    setError(null);
  }, [open, salary]);

  const month = salary?.currentMonth ?? currentDate('Asia/Tashkent').slice(0, 7);
  const old = salary?.current ? t.salaries.tariffOption(salary.current.tariffName, formatCurrency(salary.current.amount)) : null;
  const changed = (salary?.current?.tariffId ?? null) !== tariffId;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await salariesApi.setTeacherSalary(teacherId, { tariffId });
      onClose();
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.salaries.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t.salaries.setTariffTitle(teacherName)} size="md">
      {isLoading ? (
        <Spinner />
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <TariffPicker tariffs={tariffs} tariffId={tariffId} onChange={setTariffId} />
          {changed && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
              {old ? t.salaries.appliesFrom(formatMonth(month), old) : t.salaries.appliesFromOnly(formatMonth(month))}
            </p>
          )}
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="flex justify-end gap-3 pt-1">
            <Button type="button" variant="secondary" onClick={onClose}>{t.common.cancel}</Button>
            <Button type="submit" disabled={saving || !changed}>{saving ? t.common.saving : t.common.save}</Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
