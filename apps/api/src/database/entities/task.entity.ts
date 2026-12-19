import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import type { TaskKind, TaskStatus } from '@edu/contracts';
import { TimestampedOrgOwnedEntity } from './base.entity';
import { Student } from './student.entity';
import { User } from './user.entity';

/**
 * Work a boss hands to a member of staff.
 *
 * There is no `overdue` column on purpose. Whether a task is late is a
 * question about today, and a stored answer is wrong by the next morning —
 * it is derived on every read from `dueDate` and the organization's clock.
 *
 * `overdueNotifiedAt` is a different thing: not "is it late" but "have we
 * already told them it is", which is a fact about the past and so is stored.
 * Without it the daily sweep would send the same notification every day.
 */
@Entity('tasks')
@Index(['organizationId', 'assigneeId', 'status'])
@Index(['organizationId', 'studentId'])
export class Task extends TimestampedOrgOwnedEntity {
  /**
   * On a `payment` task, a plain fallback for a reader that knows nothing of
   * them: its facts are on its case (`PaymentStop`).
   */
  @Column({ type: 'text' })
  description: string;

  /** `payment`: made and closed by the payment stops (`PaymentStopsService`), never by hand. */
  @Column({ type: 'varchar', length: 20, default: 'ordinary' })
  kind: TaskKind;

  @Column({ type: 'date', nullable: true })
  dueDate: string | null;

  @Column({ type: 'varchar', length: 20, default: 'open' })
  status: TaskStatus;

  /** Staff only, and never null: an unassigned task is a note, not a task. */
  @Column({ type: 'uuid' })
  assigneeId: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'assignee_id' })
  assignee: User;

  /** The student this is about, when it is about one at all. */
  @Column({ type: 'uuid', nullable: true })
  studentId: string | null;

  @ManyToOne(() => Student, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'student_id' })
  student: Student | null;

  /** Null once the boss who wrote it is gone; the task itself outlives them. */
  @Column({ type: 'uuid', nullable: true })
  createdById: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'created_by_id' })
  createdBy: User | null;

  @Column({ type: 'timestamptz', nullable: true })
  completedAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  overdueNotifiedAt: Date | null;
}
