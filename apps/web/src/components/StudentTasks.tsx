import { useState } from 'react';
import { ClipboardPlus } from 'lucide-react';
import type { TaskDto } from '@edu/contracts';
import { useRefresh, useTasks } from '@/queries/hooks';
import { TASK_KEYS } from '@/queries/keys';
import { TaskFormModal } from '@/components/TaskFormModal';
import { TaskList } from '@/components/TaskList';
import { Button } from '@/components/ui';
import { useI18n } from '@/i18n';
import { useCan } from '@/lib/permissions';

/**
 * The button a boss uses to hand out work about this student.
 *
 * Admins only, and hidden rather than disabled for everyone else: a button
 * that exists but refuses is a worse answer than no button.
 */
export function StudentTaskButton({ studentId, studentName }: { studentId: string; studentName: string }) {
  const { t } = useI18n();
  const can = useCan();
  const refresh = useRefresh(TASK_KEYS);
  const [open, setOpen] = useState(false);

  if (!can('tasks.create')) return null;

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <ClipboardPlus size={16} /> {t.tasks.addTitle}
      </Button>
      <TaskFormModal
        open={open}
        task={null}
        studentId={studentId}
        studentName={studentName}
        onClose={() => setOpen(false)}
        onSaved={refresh}
      />
    </>
  );
}

/**
 * The outstanding work on this student, above everything else on the page.
 *
 * Only unfinished tasks appear here. Once something is done or called off it
 * drops out and lives in the Task history tab instead — the top of a profile
 * is for what still needs doing, not a ledger.
 */
export function StudentOpenTasks({ studentId }: { studentId: string }) {
  const { t } = useI18n();
  const can = useCan();
  const refresh = useRefresh(TASK_KEYS);
  const [editing, setEditing] = useState<TaskDto | null>(null);

  const { data } = useTasks({ studentId, open: true });
  const tasks = data ?? [];
  if (tasks.length === 0) return null;

  const overdue = tasks.filter((x) => x.overdue).length;

  return (
    <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold text-slate-900">
          {t.tasks.onStudent} <span className="font-normal text-slate-400">({tasks.length})</span>
        </h2>
        {overdue > 0 && <span className="text-xs font-semibold text-rose-600">{t.tasks.overdueCount(overdue)}</span>}
      </div>

      <TaskList
        tasks={tasks}
        canManage={can('tasks.update')}
        canDelete={can('tasks.delete')}
        showStudent={false}
        onEdit={can('tasks.update') ? setEditing : undefined}
        onChanged={refresh}
        empty={t.tasks.emptyOpen}
      />

      <TaskFormModal
        open={editing !== null}
        task={editing}
        onClose={() => setEditing(null)}
        onSaved={refresh}
      />
    </div>
  );
}

/** Everything already done or called off for this student. */
export function StudentTaskHistory({ studentId }: { studentId: string }) {
  const { t } = useI18n();
  const can = useCan();
  const refresh = useRefresh(TASK_KEYS);
  const { data } = useTasks({ studentId, open: false });

  return (
    <TaskList
      tasks={data ?? []}
      canManage={can('tasks.update')}
      canDelete={can('tasks.delete')}
      showStudent={false}
      onChanged={refresh}
      empty={t.tasks.emptyDone}
    />
  );
}
