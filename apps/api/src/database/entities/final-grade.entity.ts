import { Column, Entity } from 'typeorm';
import type { ActorType } from '@edu/contracts';
import { TimestampedOrgOwnedEntity } from './base.entity';

/**
 * A confirmed period grade, or with `gradingPeriodId` null, the year grade.
 * The system only ever suggests these; a person confirms them.
 */
@Entity('final_grades')
export class FinalGrade extends TimestampedOrgOwnedEntity {
  @Column({ type: 'uuid' })
  studentId: string;

  @Column({ type: 'uuid' })
  subjectId: string;

  @Column({ type: 'uuid' })
  classId: string;

  @Column({ type: 'uuid' })
  academicYearId: string;

  @Column({ type: 'uuid', nullable: true })
  gradingPeriodId: string | null;

  @Column({ type: 'smallint' })
  value: number;

  @Column({ type: 'varchar', length: 10 })
  confirmedByType: ActorType;

  @Column({ type: 'uuid' })
  confirmedById: string;
}
