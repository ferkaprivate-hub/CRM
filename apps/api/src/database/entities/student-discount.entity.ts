import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import type { DiscountApplyTo } from '@edu/contracts';
import { TimestampedOrgOwnedEntity } from './base.entity';
import { Course } from './course.entity';
import { Discount } from './discount.entity';
import { Student } from './student.entity';

/** Applies a `Discount` to one student's enrollment in one course. */
@Entity('student_discounts')
@Index(['studentId', 'courseId'])
export class StudentDiscount extends TimestampedOrgOwnedEntity {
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

  @Column({ type: 'uuid' })
  discountId: string;

  @ManyToOne(() => Discount, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'discount_id' })
  discount: Discount;

  @Column({ type: 'varchar', length: 20, default: 'all_months' })
  applyTo: DiscountApplyTo;

  /**
   * Set only when `applyTo === 'specific_month'`, and always the first day of
   * that month. A CHECK ties the two columns together so neither can be set
   * without the other.
   */
  @Column({ type: 'date', nullable: true })
  targetMonth: string | null;

  /**
   * An every-month discount starts with this month (its first day). Null:
   * from the first month billed. Set when a student is added to a course
   * centre's group with "apply to the month they join" unticked.
   */
  @Column({ type: 'date', nullable: true })
  fromMonth: string | null;
}
