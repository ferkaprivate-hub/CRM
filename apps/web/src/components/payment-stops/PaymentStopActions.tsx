import { useState, type FormEvent } from 'react';
import { currentDate } from '@edu/core';
import { PAYMENT_STOP_EXTRA_MAX_DAYS } from '@edu/contracts';
import { enrollmentsApi } from '@/api/resources';
import { ApiError } from '@/api/http';
import { Button, Input, Modal } from '@/components/ui';
import { useI18n } from '@/i18n';
import { notify } from '@/lib/feedback';
import { useCan } from '@/lib/permissions';
import { nextFeeLine, owesLine, type StoppedStudent } from '@/lib/paymentStops';
import { formatCurrency } from '@/lib/format';
import { addDays } from '@/lib/school';
import { useRefresh } from '@/queries/hooks';
import { FINANCE_KEYS } from '@/queries/keys';

/** Which of the two dialogs is open, and about whom (as they were when it was pressed). */
export interface StopRequest {
  kind: 'continue' | 'extraTime';
  student: StoppedStudent;
}

/**
 * The two buttons beside a stopped student, for whoever may let them study
 * (`groups.resume`). The dialog belongs to the page, not to the row: the row
 * goes away the moment the student is let back.
 */
export function PaymentStopButtons({ student, onAsk }: { student: StoppedStudent; onAsk: (request: StopRequest) => void }) {
  const { t } = useI18n();
  const can = useCan();
  if (!can('groups.resume')) return null;
  const look = 'flex-1 max-sm:min-h-[2.5rem] sm:w-full sm:flex-none';
  return (
    <div className="flex w-full gap-2 sm:w-44 sm:shrink-0 sm:flex-col sm:gap-1.5">
      <Button size="sm" className={look} onClick={() => onAsk({ kind: 'continue', student })}>
        {t.paymentStops.continue}
      </Button>
      <Button size="sm" variant="secondary" className={look} onClick={() => onAsk({ kind: 'extraTime', student })}>
        {student.state === 'extraTime' ? t.paymentStops.changeDay : t.paymentStops.giveTime}
      </Button>
    </div>
  );
}

export function PaymentStopDialog({ request, onClose }: { request: StopRequest | null; onClose: () => void }) {
  const { t } = useI18n();
  const refresh = useRefresh(FINANCE_KEYS);

  /**
   * Null when it went through, or the reason to show in the dialog. Somebody
   * faster, or a payment that came in meanwhile (409), leaves nothing to do
   * here: the message is shown, the dialog goes and the page catches up.
   */
  const run = async (action: () => Promise<unknown>): Promise<string | null> => {
    try {
      await action();
    } catch (err) {
      if (!(err instanceof ApiError)) return t.paymentStops.failed;
      if (err.status !== 409) return err.message;
      notify.error(err.message);
    }
    onClose();
    await refresh();
    return null;
  };

  if (!request) return null;
  const Dialog = request.kind === 'continue' ? ContinueDialog : ExtraTimeDialog;
  return <Dialog key={request.student.enrollmentId} student={request.student} run={run} onClose={onClose} />;
}

interface DialogProps {
  student: StoppedStudent;
  run: (action: () => Promise<unknown>) => Promise<string | null>;
  onClose: () => void;
}

function ContinueDialog({ student, run, onClose }: DialogProps) {
  const { t } = useI18n();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    setSaving(true);
    setError(null);
    const refused = await run(() => enrollmentsApi.continueStudies(student.enrollmentId));
    setError(refused);
    setSaving(false);
  };

  return (
    <Modal open onClose={() => !saving && onClose()} title={t.paymentStops.continueTitle} size="sm">
      <p className="text-sm text-slate-600">
        {student.state === 'stopped'
          ? t.paymentStops.backToday(student.studentName)
          : t.paymentStops.keepsStudying(student.studentName)}{' '}
        {student.owed ? t.paymentStops.debtStays(formatCurrency(student.owed)) : t.paymentStops.debtStaysNoSum}{' '}
        {nextFeeLine(t, student)}
      </p>
      {error && <p className="mt-3 text-sm text-rose-600">{error}</p>}
      <div className="mt-5 flex justify-end gap-3">
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          {t.common.cancel}
        </Button>
        <Button onClick={() => void confirm()} disabled={saving}>
          {saving ? t.common.saving : t.paymentStops.continue}
        </Button>
      </div>
    </Modal>
  );
}

/** The day the form starts on when none was given yet: a few days, as staff usually allow. */
const USUAL_DAYS = 4;

/**
 * A day until which they may study. The browser greys out the days that cannot
 * be chosen; one typed anyway is refused by the server, whose message names
 * the first and the last day in the reader's language.
 */
function ExtraTimeDialog({ student, run, onClose }: DialogProps) {
  const { t } = useI18n();
  const [today] = useState(() => currentDate('Asia/Tashkent'));
  const [until, setUntil] = useState(student.extraUntil ?? addDays(today, USUAL_DAYS));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const owes = owesLine(t, student);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!until) return;
    setSaving(true);
    setError(null);
    const refused = await run(() => enrollmentsApi.giveExtraTime(student.enrollmentId, until));
    setError(refused);
    setSaving(false);
  };

  return (
    <Modal open onClose={() => !saving && onClose()} title={t.paymentStops.giveTime} size="sm">
      <form noValidate onSubmit={(e) => void submit(e)} className="space-y-4">
        <p className="text-sm text-slate-600">
          <b className="font-semibold text-slate-900">{student.studentName}</b> · {student.courseName}
          {owes && <span className="block">{owes}</span>}
        </p>
        <Input
          label={t.paymentStops.lastDay}
          aria-label={t.paymentStops.lastDay}
          type="date"
          min={today}
          max={addDays(today, PAYMENT_STOP_EXTRA_MAX_DAYS)}
          value={until}
          onChange={(e) => setUntil(e.target.value)}
          hint={t.paymentStops.lastDayHint}
        />
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <div className="flex justify-end gap-3 pt-1">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            {t.common.cancel}
          </Button>
          <Button type="submit" disabled={saving || !until}>
            {saving ? t.common.saving : t.common.save}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
