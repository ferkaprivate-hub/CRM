import { useState } from 'react';
import { ClipboardList, Plus } from 'lucide-react';
import type { TaskDto, TaskStatus } from '@edu/contracts';
import { useAuth } from '@/lib/auth';
import { useCan } from '@/lib/permissions';
import { useRefresh, useStaff, useTasks } from '@/queries/hooks';
import { TASK_KEYS } from '@/queries/keys';
import { TaskFormModal } from '@/components/TaskFormModal';
import { TaskList } from '@/components/TaskList';
import { Button, PageHeader, Select, Spinner } from '@/components/ui';
import { useI18n } from '@/i18n';

type View = 'open' | 'done';

/** Which tasks of a centre that stops students for an unpaid fee: those about one, the rest, or both. */
type Kind = 'all' | 'payment' | 'other';

/**
 * My tasks — and, for a boss, everybody's.
 *
 * The server decides what a request may see: an ordinary member is narrowed
 * to their own rows whatever they ask for, so the "whose" picker below is an
 * admin's convenience and not the thing keeping work private.
 */
export function Tasks() {
  const { t } = useI18n();
  const { user } = useAuth();
  const can = useCan();
  // "See everyone's tasks" is a permission now, not the admin role.
  const isAdmin = can('tasks.viewAll');
  const canCreate = can('tasks.create');
  const refresh = useRefresh(TASK_KEYS);

  const [view, setView] = useState<View>('open');
  const [kind, setKind] = useState<Kind>('all');
  // A boss opens this to see the whole school, not their own three errands;
  // a member only ever sees their own, whatever this says.
  const [assignee, setAssignee] = useState<string>(isAdmin ? 'all' : 'me');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TaskDto | null>(null);

  const { data: staffData } = useStaff({ pageSize: 100 }, isAdmin || canCreate);
  const staff = (staffData?.items ?? []).filter((u) => u.role !== 'teacher');

  const params: Record<string, unknown> = { open: view === 'open' };
  if (isAdmin && assignee !== 'all') params.assigneeId = assignee === 'me' ? user?.id : assignee;

  const { data: tasks, isLoading } = useTasks(params);
  const all = tasks ?? [];
  // A night can make many tasks about unpaid fees at once, so they can be looked
  // at apart. Offered only while there is one; without it the page is as it was.
  const about = all.filter((x) => x.payment);
  const ofKind: Record<Kind, TaskDto[]> = { all, payment: about, other: all.filter((x) => !x.payment) };
  const rows = about.length > 0 ? ofKind[kind] : all;
  const overdue = rows.filter((x) => x.overdue).length;

  // What state everything is in, at a glance — the question an admin opens
  // this page to answer.
  const counts = rows.reduce<Record<string, number>>((acc, task) => {
    acc[task.status] = (acc[task.status] ?? 0) + 1;
    return acc;
  }, {});
  const shown: TaskStatus[] = view === 'open' ? ['open', 'in_progress'] : ['done', 'cancelled'];

  const openAdd = () => {
    setEditing(null);
    setModalOpen(true);
  };

  return (
    <div>
      <PageHeader
        title={t.tasks.title}
        subtitle={overdue > 0 ? t.tasks.overdueCount(overdue) : t.tasks.subtitle}
        action={
          canCreate ? (
            <Button onClick={openAdd}>
              <Plus size={18} /> {t.tasks.addTitle}
            </Button>
          ) : undefined
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex gap-1 rounded-lg border border-slate-200 bg-white p-1">
          {(['open', 'done'] as const).map((key) => (
            <button
              key={key}
              onClick={() => setView(key)}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
                view === key ? 'bg-sky-50 text-sky-700' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              {key === 'open' ? t.tasks.viewOpen : t.tasks.viewDone}
            </button>
          ))}
        </div>

        {isAdmin && (
          <Select value={assignee} onChange={(e) => setAssignee(e.target.value)}>
            <option value="me">{t.tasks.mine}</option>
            <option value="all">{t.tasks.everyone}</option>
            {staff.map((u) => (
              <option key={u.id} value={u.id}>
                {u.fullName}
              </option>
            ))}
          </Select>
        )}

        {about.length > 0 && (
          <div role="group" aria-label={t.paymentStops.task.filter} className="flex gap-1 rounded-lg border border-slate-200 bg-white p-1">
            {(['all', 'payment', 'other'] as const).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={kind === key}
                onClick={() => setKind(key)}
                className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
                  kind === key ? 'bg-sky-50 text-sky-700' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {t.paymentStops.task[key]} <span className="font-normal tabular-nums text-slate-400">{ofKind[key].length}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* A tally of the rows on screen, so "who is on what" needs no counting. */}
      {rows.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2">
          {shown.map((status) => (
            <span
              key={status}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600"
            >
              {t.tasks.status[status]} <span className="font-semibold text-slate-900">{counts[status] ?? 0}</span>
            </span>
          ))}
          {overdue > 0 && (
            <span className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700">
              {t.tasks.overdueCount(overdue)}
            </span>
          )}
        </div>
      )}

      {isLoading ? (
        <Spinner />
      ) : (
        <TaskList
          tasks={rows}
          canManage={can('tasks.update')}
          canDelete={can('tasks.delete')}
          onEdit={
            can('tasks.update')
              ? (task) => {
                  setEditing(task);
                  setModalOpen(true);
                }
              : undefined
          }
          onChanged={refresh}
          empty={view === 'open' ? t.tasks.emptyOpen : t.tasks.emptyDone}
        />
      )}

      {all.length === 0 && view === 'open' && (
        <div className="mt-3 flex flex-col items-center gap-3">
          <p className="flex items-center gap-2 text-xs text-slate-400">
            <ClipboardList size={14} /> {canCreate ? t.tasks.emptyHintAdmin : t.tasks.emptyHint}
          </p>
          {canCreate && (
            <Button variant="secondary" size="sm" onClick={openAdd}>
              <Plus size={15} /> {t.tasks.addTitle}
            </Button>
          )}
        </div>
      )}

      <TaskFormModal
        open={modalOpen}
        task={editing}
        onClose={() => setModalOpen(false)}
        onSaved={refresh}
      />
    </div>
  );
}
