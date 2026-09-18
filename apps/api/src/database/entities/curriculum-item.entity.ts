import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import { TimestampedOrgOwnedEntity } from './base.entity';
import type { LessonType } from './lesson-type.entity';
import type { Subject } from './subject.entity';

/** A subject taught in a grade level for a year, and how many lessons a week. */
@Entity('curriculum')
export class CurriculumItem extends TimestampedOrgOwnedEntity {
  @Column({ type: 'uuid' })
  academicYearId: string;

  @Column({ type: 'smallint' })
  gradeLevel: number;

  @Column({ type: 'uuid' })
  subjectId: string;

  @ManyToOne('Subject', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'subject_id' })
  subject: Subject;

  @Column({ type: 'uuid', nullable: true })
  lessonTypeId: string | null;

  @ManyToOne('LessonType', { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'lesson_type_id' })
  lessonType: LessonType | null;

  @Column({ type: 'smallint' })
  weeklyHours: number;

  @Column({ type: 'boolean', default: false })
  archived: boolean;
}
