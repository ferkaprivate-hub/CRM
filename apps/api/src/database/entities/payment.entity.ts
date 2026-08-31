import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import type { PaymentStatus, PaymentType } from '@edu/contracts';
import { TimestampedOrgOwnedEntity } from './base.entity';
import { NumericTransformer } from '../transformers';
import { Course } from './course.entity';
import { Student } from './student.entity';

@Entity('payments')
export class Payment extends TimestampedOrgOwnedEntity {
  @Column({ type: 'uuid' })
  studentId: string;

  @ManyToOne(() => Student, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'student_id' })
  student: Student;

  @Column({ type: 'uuid' })
  courseId: string;

  @ManyToOne(() => Course, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'course_id' })
  course: Course;

  /** What is owed for this month, after discounts. */
  @Column({
    type: 'numeric',
    precision: 14,
    scale: 2,
    default: 0,
    transformer: NumericTransformer,
  })
  amount: number;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 2,
    default: 0,
    transformer: NumericTransformer,
  })
  amountPaid: number;

  /**
   * Always the FIRST day of the billed month. A CHECK enforces that, so the
   * partial unique index below cannot be defeated by two rows that differ only
   * in day-of-month.
   */
  @Index()
  @Column({ type: 'date' })
  billingMonth: string;

  @Column({ type: 'date', nullable: true })
  dueDate: string | null;

  @Index()
  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status: PaymentStatus;

  @Column({ type: 'varchar', length: 20, default: 'monthly' })
  paymentType: PaymentType;

  /**
   * Free-form, validated in the service against that org's
   * `settings.paymentMethods`. Deliberately NOT a CHECK constraint: the old
   * schema hard-coded the list and rejected `'bank'`, which its own default
   * settings offered.
   */
  @Column({ type: 'varchar', length: 30, nullable: true })
  paymentMethod: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  paidAt: Date | null;

  @Column({ type: 'text', nullable: true })
  notes: string | null;
}
