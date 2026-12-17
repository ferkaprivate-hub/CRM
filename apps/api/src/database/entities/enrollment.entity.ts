import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import type { EnrollmentStatus } from '@edu/contracts';
import { TimestampedOrgOwnedEntity } from './base.entity';
import { NumericTransformer } from '../transformers';
import { Course } from './course.entity';
import { Student } from './student.entity';

/**
 * Links a student to a course.
 *
 * The old table had NO `organization_id` at all, while the frontend filtered on
 * one — so its RLS policy could not scope anything and the table was readable
 * across every tenant. The column is now mandatory, and the composite foreign
 * keys added in the constraints migration point at `(id, organization_id)` on
 * both parents, which makes enrolling org A's student into org B's course
 * impossible at the database level rather than merely discouraged.
 */
@Entity('enrollments')
export class Enrollment extends TimestampedOrgOwnedEntity {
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

  @Column({ type: 'date' })
  enrollmentDate: string;

  @Index()
  @Column({ type: 'varchar', length: 20, default: 'active' })
  status: EnrollmentStatus;

  /**
   * The last day the student was in the group; null while they still are.
   * Attendance needs it: a student who left in March still belongs on
   * February's register, and not on April's.
   */
  @Column({ type: 'date', nullable: true })
  endedOn: string | null;

  /**
   * Per-student override of `course.monthlyFee`. NULLABLE on purpose.
   *
   * The old column was NOT NULL defaulting to 0, and the engine resolved it
   * with `Number(fee) || course.monthly_fee` — so a legitimate fee of zero (a
   * full scholarship) was treated as "not set" and the student was billed the
   * full course fee anyway. Nullable + `??` makes zero expressible.
   */
  @Column({
    type: 'numeric',
    precision: 14,
    scale: 2,
    nullable: true,
    transformer: NumericTransformer,
  })
  individualMonthlyFee: number | null;

  /**
   * The first day of the newest month "Continue studies" forgave: months up to
   * it never stop the student in this enrolment again (the debt stays).
   * Cleared when they leave, so someone who comes back starts clean.
   */
  @Column({ type: 'date', nullable: true })
  stopsForgivenMonth: string | null;

  /**
   * He left this group for another by a move (course centres, work item #23).
   * Billed up to `endedOn` in an Oylik centre too, so what he still owes here
   * stays owed, with that last month split by lessons.
   */
  @Column({ type: 'boolean', default: false })
  endedByMove: boolean;

  /** He came into this group by a move: the month he joins is split by lessons whatever the centre's type. */
  @Column({ type: 'boolean', default: false })
  startedByMove: boolean;

  /** The group he moved to, for this group's list; null once that group is deleted. */
  @Column({ type: 'uuid', nullable: true })
  movedToCourseId: string | null;

  @ManyToOne(() => Course, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'moved_to_course_id' })
  movedToCourse?: Course | null;
}
