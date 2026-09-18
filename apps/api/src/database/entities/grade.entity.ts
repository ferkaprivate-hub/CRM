import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import type { ActorType } from '@edu/contracts';
import { TimestampedOrgOwnedEntity } from './base.entity';
import type { LessonSession } from './lesson-session.entity';
import type { LessonType } from './lesson-type.entity';
import type { Teacher } from './teacher.entity';

/**
 * One mark. Traceable to the student, subject, class, period, the teacher it
 * belongs to and whoever typed it. Removing a mark voids it (`voidedAt`) rather
 * than deleting it — academic history is never destroyed.
 */
@Entity('grades')
export class Grade extends TimestampedOrgOwnedEntity {
  @Column({ type: 'uuid' })
  studentId: string;

  @Column({ type: 'uuid' })
  subjectId: string;

  @Column({ type: 'uuid' })
  classId: string;

  @Column({ type: 'uuid' })
  academicYearId: string;

  @Column({ type: 'uuid' })
  gradingPeriodId: string;

  @Column({ type: 'uuid', nullable: true })
  teacherId: string | null;

  @ManyToOne('Teacher', { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'teacher_id' })
  teacher: Teacher | null;

  /** The dated lesson it was given in; null for a mark added from the journal. */
  @Column({ type: 'uuid', nullable: true })
  lessonSessionId: string | null;

  @ManyToOne('LessonSession', { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'lesson_session_id' })
  lessonSession: LessonSession | null;

  @Column({ type: 'uuid', nullable: true })
  lessonTypeId: string | null;

  @ManyToOne('LessonType', { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'lesson_type_id' })
  lessonType: LessonType | null;

  @Column({ type: 'smallint' })
  value: number;

  @Column({ type: 'date' })
  gradeDate: string;

  @Column({ type: 'text', nullable: true })
  comment: string | null;

  @Column({ type: 'varchar', length: 10 })
  enteredByType: ActorType;

  @Column({ type: 'uuid' })
  enteredById: string;

  @Column({ type: 'timestamptz', nullable: true })
  voidedAt: Date | null;
}
