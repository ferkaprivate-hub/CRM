import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { TaskDto } from '@edu/contracts';
import { tasksApi } from '@/api/resources';
import { ApiError } from '@/api/http';
import { useStaff } from '@/queries/hooks';
import { Button, Input, Modal, Select, Textarea } from '@/components/ui';
import { useI18n } from '@/i18n';

interface Props {
  open: boolean;
  /** The task being edited, or null when creating one. */
  task: TaskDto | null;
  /** Pre-attaches the task to a student when opened from their page. */
  studentId?: string | null;
  studentName?: string | null;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}

/**
 * The boss's modal: what needs doing, by when, and by whom.
 *
 * Teachers are absent from the assignee list because they are absent from
 * the whole feature — they never see the Staff screens, so a task given to
 * one would be a task nobody could open.
 *
 * A task about an unpaid fee is EduWay's own: here it can only be given to
 * somebody else.
 */
export function TaskFormModal({ open, task, studentId, studentName, onClose, onSaved }: Props) {
  const { t } = useI18n();
  const { data: staffData } = useStaff({ pageSize: 100 });
  const staff = useMemo(
    () => (staffData?.items ?? []).filter((u) => u.role !== 'teacher' && u.status === 'active'),
    [staffData],
  );

  const [description, setDescription] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [saving, setSaving] = useState(false);
  const payment = task?.payment ?? null;
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDescription(task?.description ?? '');
    setAssigneeId(task?.assigneeId ?? '');
    setDueDate(task?.dueDate ?? '');
    setError(null);
  }, [open, task]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (task && payment) {
        await tasksApi.update(task.id, { assigneeId });
      } else if (task) {
        await tasksApi.update(task.id, {
          description,
          assigneeId,
          dueDate: dueDate || null,
        });
      } else {
        await tasksApi.create({
          description,
          assigneeId,
          dueDate: dueDate || null,
          studentId: studentId ?? null,
        });
      }
      onClose();
      await onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.tasks.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={payment ? t.paymentStops.task.give : task ? t.tasks.editTitle : t.tasks.addTitle}>
      <form onSubmit={submit} className="space-y-4">
        {/* Only when creating: an existing task already shows whose it is. */}
        {!task && studentName && (
          <p className="rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-800">{t.tasks.about(studentName)}</p>
        )}

        {payment ? (
          <p className="text-sm text-slate-600">
            <b className="font-semibold text-slate-900">{t.paymentStops.task.title(task?.studentName ?? '')}</b> · {payment.courseName}
          </p>
        ) : (
          <Textarea
            label={`${t.tasks.description} *`}
            required
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t.tasks.descriptionPlaceholder}
          />
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select
            label={`${t.tasks.assignee} *`}
            required
            value={assigneeId}
            onChange={(e) => setAssigneeId(e.target.value)}
          >
            <option value="">{t.tasks.chooseAssignee}</option>
            {staff.map((u) => (
              <option key={u.id} value={u.id}>
                {u.fullName}
              </option>
            ))}
          </Select>

          {!payment && (
            <div>
              <Input label={t.tasks.deadline} type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              <p className="mt-1 text-xs text-slate-500">{t.tasks.deadlineHint}</p>
            </div>
          )}
        </div>

        {staff.length === 0 && <p className="text-xs text-amber-700">{t.tasks.noStaff}</p>}
        {error && <p className="text-sm text-rose-600">{error}</p>}

        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button type="submit" disabled={saving || !description.trim() || !assigneeId}>
            {saving ? t.common.saving : payment ? t.common.save : task ? t.common.saveChanges : t.tasks.addTitle}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
