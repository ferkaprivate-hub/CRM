import { Column, Entity, JoinColumn, ManyToOne, OneToMany } from 'typeorm';
import type { PaymentStopOutcome } from '@edu/contracts';
import { NumericTransformer } from '../transformers';
import { TimestampedOrgOwnedEntity } from './base.entity';
import { Course } from './course.entity';
import { Enrollment } from './enrollment.entity';
import { Student } from './student.entity';
import { Task } from './task.entity';
import { User } from './user.entity';

/**
 * A student stopped in one group for an unpaid fee, at a course centre (the
 * owner's decisions of 2026-12-14): one case, from the night they are stopped
 * until they pay everything late, staff let them continue, they leave the
 * group, or the centre turns stopping off.
 *
 * Open while `endedOn` is null. Whether the student is stopped *now* or studies
 * on extra time is not a column: they are stopped while one of `periods` has no
 * `resumedOn`. `owed` and `owedMonths` are refreshed while the case runs, so
 * that a case that ended keeps what was owed; anything that shows an open
 * case's sum works it out from the timeline instead.
 */
@Entity('payment_stops')
export class PaymentStop extends TimestampedOrgOwnedEntity {
  /** Null once the enrolment itself was deleted; the case has ended by then. */
  @Column({ type: 'uuid', nullable: true })
  enrollmentId: string | null;

  @ManyToOne(() => Enrollment, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'enrollment_id' })
  enrollment?: Enrollment | null;

  @Column({ type: 'uuid' })
  studentId: string;

  @ManyToOne(() => Student, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'student_id' })
  student?: Student;

  @Column({ type: 'uuid', nullable: true })
  courseId: string | null;

  @ManyToOne(() => Course, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'course_id' })
  course?: Course | null;

  /** Copied, so a task still names the group after the group was deleted. */
  @Column({ type: 'varchar', length: 200 })
  courseName: string;

  /** Who taught the group when the case ended; empty while it runs. */
  @Column({ type: 'varchar', length: 200, array: true, default: () => "'{}'" })
  teacherNames: string[];

  @Column({ type: 'uuid', nullable: true })
  taskId: string | null;

  @ManyToOne(() => Task, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'task_id' })
  task?: Task | null;

  @Column({ type: 'date' })
  startedOn: string;

  /** The last day of the extra time, that day included. */
  @Column({ type: 'date', nullable: true })
  extraUntil: string | null;

  @Column({ type: 'uuid', nullable: true })
  extraById: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'extra_by_id' })
  extraBy?: User | null;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: NumericTransformer })
  owed: number;

  /** `YYYY-MM`, oldest first. */
  @Column({ type: 'varchar', length: 7, array: true, default: () => "'{}'" })
  owedMonths: string[];

  @Column({ type: 'varchar', length: 10, nullable: true })
  outcome: PaymentStopOutcome | null;

  @Column({ type: 'date', nullable: true })
  endedOn: string | null;

  @OneToMany(() => PaymentStopPeriod, (period) => period.stop)
  periods?: PaymentStopPeriod[];
}

/**
 * The days of a case the student was really stopped: from `stoppedOn` up to but
 * not including `resumedOn`, because coming back at 14:00 frees the whole day.
 * Kept after the case ends, since an old lesson's register asks about its day.
 */
@Entity('payment_stop_periods')
export class PaymentStopPeriod extends TimestampedOrgOwnedEntity {
  @Column({ type: 'uuid' })
  stopId: string;

  @ManyToOne(() => PaymentStop, (stop) => stop.periods, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'stop_id' })
  stop?: PaymentStop;

  @Column({ type: 'date' })
  stoppedOn: string;

  @Column({ type: 'date', nullable: true })
  resumedOn: string | null;
}
