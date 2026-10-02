import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import { TimestampedOrgOwnedEntity } from './base.entity';
import type { SchoolClass } from './school-class.entity';
import type { Subject } from './subject.entity';
import type { Teacher } from './teacher.entity';

/**
 * This class studies this subject, taught by this teacher. The timetable may
 * only schedule a subject that has a row here, and a teacher may only grade
 * the class × subject pairs that name them.
 */
@Entity('class_subject_assignments')
export class ClassSubjectAssignment extends TimestampedOrgOwnedEntity {
  @Column({ type: 'uuid' })
  classId: string;

  @ManyToOne('SchoolClass', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'class_id' })
  schoolClass: SchoolClass;

  @Column({ type: 'uuid' })
  subjectId: string;

  @ManyToOne('Subject', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'subject_id' })
  subject: Subject;

  @Column({ type: 'uuid', nullable: true })
  teacherId: string | null;

  @ManyToOne('Teacher', { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'teacher_id' })
  teacher: Teacher | null;
}
