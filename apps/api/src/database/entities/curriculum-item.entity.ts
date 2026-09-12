import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import { TimestampedOrgOwnedEntity } from './base.entity';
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

  @Column({ type: 'smallint' })
  weeklyHours: number;

  @Column({ type: 'boolean', default: false })
  archived: boolean;
}
