import { useState } from 'react';
import { AlertTriangle, Check, ExternalLink, Pencil, Play, Trash2, Undo2, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { TaskDto, TaskStatus } from '@edu/contracts';
import { tasksApi } from '@/api/resources';
import { ApiError } from '@/api/http';
import { formatDate } from '@/lib/format';
import { useI18n } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { ask, notify } from '@/lib/feedback';
import { PaymentStopDialog, type StopRequest } from '@/components/payment-stops/PaymentStopActions';
import { PaymentTaskRow } from '@/components/payment-stops/PaymentTaskRow';

interface Props {
  tasks: TaskDto[];
  /** May rewrite, reassign and cancel (`tasks.update`); an assignee may only move their own along. */
  canManage: boolean;
  /** May delete (`tasks.delete`). Defaults to `canManage`. */
  canDelete?: boolean;
  /** Hidden on a student's own page, where every task names the same student. */
  showStudent?: boolean;
  onEdit?: (task: TaskDto) => void;
  onChanged: () => void | Promise<void>;
  empty: string;
}

const TONE: Record<TaskStatus, string> = {
  open: 'bg-slate-100 text-slate-600',
  in_progress: 'bg-sky-50 text-sky-700',
  done: 'bg-emerald-50 text-emerald-700',
  cancelled: 'bg-slate-100 text-slate-400',
};

/**
 * One list of tasks, used on the My tasks page and on a student's profile.
 *
 * Overdue is read from the server's `overdue` flag rather than compared here:
 * a laptop with yesterday's clock, or simply left open overnight, would
 * otherwise colour the wrong rows red.
 *
 * A task about an unpaid fee (`payment`) is a row of its own: it is written
 * from its parts and closes by itself.
 */
export function TaskList({ tasks, canManage, canDelete = canManage, showStudent = true, onEdit, onChanged, empty }: Props) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [stopRequest, setStopRequest] = useState<StopRequest | null>(null);

  const setStatus = async (task: TaskDto, status: TaskStatus) => {
    try {
      await tasksApi.update(task.id, { status });
      await onChanged();
    } catch (err) {
      notify.error(err instanceof ApiError ? err.message : t.tasks.saveFailed);
    }
  };

  const remove = async (task: TaskDto) => {
    if (!(await ask({ message: t.tasks.confirmDelete, action: 'delete' }))) return;
    try {
      await tasksApi.remove(task.id);
      await onChanged();
    } catch (err) {
      notify.error(err instanceof ApiError ? err.message : t.tasks.saveFailed);
    }
  };

  // Beside the rows, not in one: the row goes as soon as the student is let back.
  const dialog = <PaymentStopDialog request={stopRequest} onClose={() => setStopRequest(null)} />;

  if (tasks.length === 0) {
    return (
      <>
        <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-400">{empty}</p>
        {dialog}
      </>
    );
  }

  return (
    <>
      <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
        {tasks.map((task) => {
          if (task.payment) {
            return (
              <PaymentTaskRow
                key={task.id}
                task={task}
                payment={task.payment}
                canMove={canManage || task.assigneeId === user?.id}
                canDelete={canDelete}
                showStudent={showStudent}
                onEdit={canManage ? onEdit : undefined}
                onStatus={(row, status) => void setStatus(row, status)}
                onRemove={(row) => void remove(row)}
                onAsk={setStopRequest}
              />
            );
          }
          const finished = task.status === 'done' || task.status === 'cancelled';
          return (
            <div key={task.id} className="flex flex-wrap items-start gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className={`text-sm ${finished ? 'text-slate-400 line-through' : 'text-slate-900'}`}>
                  {task.description}
                </p>

                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  <span className={`rounded-md px-2 py-0.5 font-medium ${TONE[task.status]}`}>
                    {t.tasks.status[task.status]}
                  </span>

                  {task.dueDate && (
                    <span
                      className={
                        task.overdue ? 'flex items-center gap-1 font-semibold text-rose-600' : 'text-slate-500'
                      }
                    >
                      {task.overdue && <AlertTriangle size={13} />}
                      {task.overdue ? t.tasks.overdueOn(formatDate(task.dueDate)) : t.tasks.dueOn(formatDate(task.dueDate))}
                    </span>
                  )}

                  <span className="text-slate-500">{t.tasks.assignedTo(task.assigneeName)}</span>
                  {/* The whole point of naming a student is being able to get
                      to them; reading the name and then hunting for it in the
                      list is what made this hard to follow. */}
                  {showStudent && task.studentId && task.studentName && (
                    <button
                      onClick={() => navigate(`/students/${task.studentId}`)}
                      className="inline-flex items-center gap-1 font-medium text-sky-700 underline-offset-2 hover:underline"
                    >
                      {task.studentName}
                      <ExternalLink size={11} />
                    </button>
                  )}
                  {task.createdByName && <span className="text-slate-400">· {t.tasks.by(task.createdByName)}</span>}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-0.5">
                {!finished && task.status === 'open' && (
                  <button
                    onClick={() => setStatus(task, 'in_progress')}
                    title={t.tasks.start}
                    className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600"
                  >
                    <Play size={15} />
                  </button>
                )}
                {!finished && (
                  <button
                    onClick={() => setStatus(task, 'done')}
                    title={t.tasks.markDone}
                    className="rounded-lg p-1.5 text-slate-400 transition hover:bg-emerald-50 hover:text-emerald-600"
                  >
                    <Check size={15} />
                  </button>
                )}
                {finished && (
                  <button
                    onClick={() => setStatus(task, 'open')}
                    title={t.tasks.reopen}
                    className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600"
                  >
                    <Undo2 size={15} />
                  </button>
                )}
                {canManage && !finished && (
                  <button
                    onClick={() => setStatus(task, 'cancelled')}
                    title={t.tasks.cancel}
                    className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                  >
                    <X size={15} />
                  </button>
                )}
                {canManage && onEdit && (
                  <button
                    onClick={() => onEdit(task)}
                    title={t.common.edit}
                    className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600"
                  >
                    <Pencil size={15} />
                  </button>
                )}
                {canDelete && (
                  <button
                    onClick={() => remove(task)}
                    title={t.common.delete}
                    className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600"
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {dialog}
    </>
  );
}
