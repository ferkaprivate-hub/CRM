import type { DateOnly, Timestamp } from './common';
import type { PaymentTaskDto } from './payment-stops';

/**
 * Work a boss hands to a member of staff.
 *
 * A task may hang off a student — "ring this parent about the fees" — or
 * stand on its own. The student is therefore optional, and the assignee is
 * not: an unassigned task is a note, and notes belong somewhere else.
 */

export const TASK_STATUSES = ['open', 'in_progress', 'done', 'cancelled'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

/** Statuses that still want doing. Anything else is history. */
export const OPEN_TASK_STATUSES: readonly TaskStatus[] = ['open', 'in_progress'];

/**
 * `ordinary`: somebody wrote it. `payment`: EduWay made it for a student it
 * stopped for an unpaid fee (`PaymentStopDto`), and closes it by itself.
 */
export const TASK_KINDS = ['ordinary', 'payment'] as const;
export type TaskKind = (typeof TASK_KINDS)[number];

export interface TaskDto {
  id: string;
  description: string;
  /** Optional: a task with no deadline simply never runs late. */
  dueDate: DateOnly | null;
  status: TaskStatus;
  assigneeId: string;
  assigneeName: string;
  studentId: string | null;
  studentName: string | null;
  createdById: string | null;
  createdByName: string | null;
  /**
   * Past its deadline and still to do.
   *
   * Decided by the server on every read, from the organization's own clock,
   * and never stored — a stored flag would be wrong by morning, and the whole
   * point is that it turns red the day it should.
   */
  overdue: boolean;
  completedAt: Timestamp | null;
  createdAt: Timestamp;
  /** Added 2026-12-14; absent from older servers, where every task is ordinary. */
  kind?: TaskKind;
  /**
   * A payment task's facts, to be written in the reader's language instead of
   * `description`, which is only a plain fallback. Null on an ordinary task.
   */
  payment?: PaymentTaskDto | null;
}

export interface CreateTaskDto {
  description: string;
  assigneeId: string;
  dueDate?: DateOnly | null;
  studentId?: string | null;
}

/**
 * On a payment task only `open` ↔ `in_progress` and another assignee are
 * accepted, and only until it closes; anything else answers 409
 * `task.paymentByItself`.
 */
export interface UpdateTaskDto {
  description?: string;
  assigneeId?: string;
  dueDate?: DateOnly | null;
  status?: TaskStatus;
}
