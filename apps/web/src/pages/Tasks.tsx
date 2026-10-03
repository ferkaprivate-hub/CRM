import { useState } from 'react';
import { ClipboardList, Plus } from 'lucide-react';
import type { TaskDto } from '@edu/contracts';
import { useAuth } from '@/lib/auth';
import { useRefresh, useStaff, useTasks } from '@/queries/hooks';
import { TASK_KEYS } from '@/queries/keys';
import { TaskFormModal } from '@/components/TaskFormModal';
import { TaskList } from '@/components/TaskList';
import { Button, PageHeader, Select, Spinner } from '@/components/ui';
import { useI18n } from '@/i18n';

type View = 'open' | 'done';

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
  const isAdmin = user?.role === 'admin';
  const refresh = useRefresh(TASK_KEYS);

  const [view, setView] = useState<View>('open');
  const [assignee, setAssignee] = useState<string>('me');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TaskDto | null>(null);

  const { data: staffData } = useStaff({ pageSize: 100 });
  const staff = (staffData?.items ?? []).filter((u) => u.role !== 'teacher');

  const params: Record<string, unknown> = { open: view === 'open' };
  if (isAdmin && assignee !== 'all') params.assigneeId = assignee === 'me' ? user?.id : assignee;

  const { data: tasks, isLoading } = useTasks(params);
  const rows = tasks ?? [];
  const overdue = rows.filter((x) => x.overdue).length;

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
          isAdmin ? (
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
      </div>

      {isLoading ? (
        <Spinner />
      ) : (
        <TaskList
          tasks={rows}
          canManage={isAdmin}
          onEdit={
            isAdmin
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

      {rows.length === 0 && view === 'open' && (
        <p className="mt-3 flex items-center justify-center gap-2 text-xs text-slate-400">
          <ClipboardList size={14} /> {t.tasks.emptyHint}
        </p>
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
