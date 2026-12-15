import { Play, Trash2, Undo2, UserCog } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { PaymentTaskDto, TaskDto, TaskStatus } from '@edu/contracts';
import { useI18n } from '@/i18n';
import { formatCurrency } from '@/lib/format';
import { useCan } from '@/lib/permissions';
import { PaymentStopButtons, type StopRequest } from './PaymentStopActions';
import { PaymentStopPill } from './PaymentStopTag';

const ICON = 'rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100';

interface Props {
  task: TaskDto;
  payment: PaymentTaskDto;
  /** May move it between "to do" and "in progress": the person it was given to, or `tasks.update`. */
  canMove: boolean;
  canDelete: boolean;
  showStudent: boolean;
  /** Give it to somebody else (`tasks.update`). Absent where that is not offered. */
  onEdit?: (task: TaskDto) => void;
  onStatus: (task: TaskDto, status: TaskStatus) => void;
  onRemove: (task: TaskDto) => void;
  onAsk: (request: StopRequest) => void;
}

/**
 * A task EduWay made for a student it stopped for an unpaid fee, written here
 * from its parts so everyone reads it in their own language.
 *
 * It closes by itself when the fee is paid, the student is allowed to continue
 * or leaves, so none of "done", "cancel", "reopen" and rewording is offered;
 * the server refuses them too. Once closed it is only history and can go.
 */
export function PaymentTaskRow({ task, payment, canMove, canDelete, showStudent, onEdit, onStatus, onRemove, onAsk }: Props) {
  const { t } = useI18n();
  const can = useCan();
  const navigate = useNavigate();
  const name = task.studentName ?? '';
  const ended = payment.state === 'ended';

  const link = (text: string, path: string | null) =>
    path ? (
      <button type="button" onClick={() => navigate(path)} className="text-left font-medium text-sky-700 underline-offset-2 hover:underline">
        {text}
      </button>
    ) : (
      text
    );
  const studentPath = task.studentId && can('students.view') ? `/students/${task.studentId}` : null;
  const groupPath = payment.courseId && can('groups.view') ? `/groups/${payment.courseId}` : null;
  const facts = [
    ...(showStudent && name ? [{ label: t.common.student, value: link(name, studentPath) }] : []),
    { label: t.common.group, value: link(payment.courseName, groupPath) },
    ...(payment.teacherNames.length > 0 ? [{ label: t.common.teacher, value: payment.teacherNames.join(', ') }] : []),
    ...(payment.owed > 0 ? [{ label: t.paymentStops.task.owes, value: formatCurrency(payment.owed) }] : []),
  ];

  return (
    <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-start">
      <div className="min-w-0 flex-1">
        <p className={`break-words text-sm ${ended ? 'text-slate-400 line-through' : 'font-semibold text-slate-900'}`}>
          {name ? t.paymentStops.task.title(name) : task.description}
        </p>

        {!ended && (
          <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm sm:flex sm:flex-wrap sm:gap-x-7 sm:gap-y-2">
            {facts.map((fact) => (
              <div key={fact.label} className="contents sm:block">
                <dt className="text-xs leading-5 text-slate-500">{fact.label}</dt>
                <dd className="break-words font-medium text-slate-900">{fact.value}</dd>
              </div>
            ))}
          </dl>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
          {payment.state === 'ended' ? (
            <span
              className={`rounded-md px-2 py-0.5 font-medium ${
                task.status === 'done' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
              }`}
            >
              {payment.outcome ? t.paymentStops.task.ended[payment.outcome] : t.tasks.status[task.status]}
            </span>
          ) : (
            <PaymentStopPill stop={{ ...payment, state: payment.state }} />
          )}
          {task.status === 'in_progress' && (
            <span className="rounded-md bg-sky-50 px-2 py-0.5 font-medium text-sky-700">{t.tasks.status.in_progress}</span>
          )}
          {/* The facts are gone from a closed one, and a student can have been stopped in two groups. */}
          {ended && payment.courseName && <span>{payment.courseName}</span>}
          <span>{t.tasks.assignedTo(task.assigneeName)}</span>
          <span className="text-slate-400">{t.paymentStops.task.byEduWay}</span>
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-end gap-2">
        {payment.state !== 'ended' && payment.enrollmentId && (
          <PaymentStopButtons
            student={{ ...payment, state: payment.state, enrollmentId: payment.enrollmentId, studentName: name }}
            onAsk={onAsk}
          />
        )}
        <div className="flex shrink-0 items-center gap-0.5">
          {!ended && canMove && task.status === 'open' && (
            <button type="button" onClick={() => onStatus(task, 'in_progress')} title={t.tasks.start} className={`${ICON} hover:text-sky-600`}>
              <Play size={15} />
            </button>
          )}
          {!ended && canMove && task.status === 'in_progress' && (
            <button type="button" onClick={() => onStatus(task, 'open')} title={t.paymentStops.task.backToOpen} className={`${ICON} hover:text-sky-600`}>
              <Undo2 size={15} />
            </button>
          )}
          {!ended && onEdit && (
            <button type="button" onClick={() => onEdit(task)} title={t.paymentStops.task.give} className={`${ICON} hover:text-sky-600`}>
              <UserCog size={15} />
            </button>
          )}
          {ended && canDelete && (
            <button type="button" onClick={() => onRemove(task)} title={t.common.delete} className={`${ICON} hover:text-rose-600`}>
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
