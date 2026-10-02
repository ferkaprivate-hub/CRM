import { useState, type FormEvent } from 'react';
import type { SchoolClassDto } from '@edu/contracts';
import { schoolApi } from '@/api/school';
import { ApiError } from '@/api/http';
import { Button, Input, Modal, Select, Textarea } from '@/components/ui';
import { useI18n } from '@/i18n';
import { useRefresh } from '@/queries/hooks';
import { SCHOOL_KEYS } from '@/queries/keys';

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Moving a student to another class of the same year. The old membership is
 * closed on this date and kept — the class history is never overwritten.
 */
export function TransferModal({
  open,
  onClose,
  studentId,
  studentName,
  classes,
}: {
  open: boolean;
  onClose: () => void;
  studentId: string;
  studentName: string;
  /** Classes of the student's current academic year, minus their own. */
  classes: SchoolClassDto[];
}) {
  const { t } = useI18n();
  const refresh = useRefresh(SCHOOL_KEYS);
  const [toClassId, setToClassId] = useState('');
  const [date, setDate] = useState(today);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await schoolApi.transfer(studentId, { toClassId, date });
      onClose();
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.school.transfer.failed);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t.school.transfer.title(studentName)} size="sm">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-500">{t.school.transfer.body}</p>
        {classes.length === 0 ? (
          <p className="text-sm text-rose-600">{t.school.transfer.noClasses}</p>
        ) : (
          <Select label={`${t.school.transfer.toClass} *`} required value={toClassId} onChange={(e) => setToClassId(e.target.value)}>
            <option value="">—</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </Select>
        )}
        <Input label={`${t.school.transfer.date} *`} type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>{t.common.cancel}</Button>
          <Button type="submit" disabled={saving || !toClassId}>
            {saving ? t.common.saving : t.school.transfer.submit}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** The student leaves for another school: archived, never deleted. */
export function RemoveFromSchoolModal({
  open,
  onClose,
  studentId,
  studentName,
}: {
  open: boolean;
  onClose: () => void;
  studentId: string;
  studentName: string;
}) {
  const { t } = useI18n();
  const refresh = useRefresh(SCHOOL_KEYS);
  const [date, setDate] = useState(today);
  const [destinationSchool, setDestination] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await schoolApi.removeFromSchool(studentId, { date, destinationSchool: destinationSchool || null, reason: reason || null });
      onClose();
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.school.removal.failed);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t.school.removal.title(studentName)} size="sm">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-500">{t.school.removal.body}</p>
        <Input label={`${t.school.removal.date} *`} type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
        <Input label={t.school.removal.destination} value={destinationSchool} onChange={(e) => setDestination(e.target.value)} />
        <Textarea label={t.school.removal.reason} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>{t.common.cancel}</Button>
          <Button type="submit" variant="danger" disabled={saving}>
            {saving ? t.common.saving : t.school.removal.submit}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
