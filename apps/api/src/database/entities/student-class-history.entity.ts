import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import type { ClassEndReason } from '@edu/contracts';
import { TimestampedOrgOwnedEntity } from './base.entity';
import type { SchoolClass } from './school-class.entity';
import type { Student } from './student.entity';

/**
 * One stretch of a student's membership in a class.
 *
 * Moving a student never edits a row's class: it closes this one (`endDate`)
 * and opens another, so "which class was she in on 3 March?" always has an
 * answer. At most one open row per student per academic year, enforced by a
 * partial unique index.
 */
@Entity('student_class_history')
export class StudentClassHistory extends TimestampedOrgOwnedEntity {
  @Column({ type: 'uuid' })
  studentId: string;

  @ManyToOne('Student', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'student_id' })
  student: Student;

  @Column({ type: 'uuid' })
  classId: string;

  @ManyToOne('SchoolClass', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'class_id' })
  schoolClass: SchoolClass;

  /** Denormalized from the class so the one-open-row index can use it. */
  @Column({ type: 'uuid' })
  academicYearId: string;

  @Column({ type: 'date' })
  startDate: string;

  @Column({ type: 'date', nullable: true })
  endDate: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  endReason: ClassEndReason | null;
}
