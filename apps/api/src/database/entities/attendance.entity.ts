import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import type { ActorType, AttendanceStatus } from '@edu/contracts';
import { TimestampedOrgOwnedEntity } from './base.entity';
import type { LessonSession } from './lesson-session.entity';
import type { Student } from './student.entity';

/**
 * One student's presence at one lesson. A unique index on
 * (session, student) makes the register a set of facts rather than a log:
 * correcting a mark overwrites the row, and the audit log keeps the old value.
 */
@Entity('attendance')
export class Attendance extends TimestampedOrgOwnedEntity {
  @Column({ type: 'uuid' })
  lessonSessionId: string;

  @ManyToOne('LessonSession', { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'lesson_session_id' })
  lessonSession: LessonSession;

  @Column({ type: 'uuid' })
  studentId: string;

  @ManyToOne('Student', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'student_id' })
  student: Student;

  @Column({ type: 'varchar', length: 20 })
  status: AttendanceStatus;

  /** Why the student was away — free text the school types, never required. */
  @Column({ type: 'varchar', length: 300, nullable: true })
  reason: string | null;

  @Column({ type: 'varchar', length: 10 })
  recordedByType: ActorType;

  @Column({ type: 'uuid' })
  recordedById: string;
}
