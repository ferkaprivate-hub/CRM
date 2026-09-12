import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import { TimestampedOrgOwnedEntity } from './base.entity';
import type { AcademicYear } from './academic-year.entity';

/** A quarter or semester. Locking it freezes every grade inside it. */
@Entity('grading_periods')
export class GradingPeriod extends TimestampedOrgOwnedEntity {
  @Column({ type: 'uuid' })
  academicYearId: string;

  @ManyToOne('AcademicYear', 'periods', { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'academic_year_id' })
  academicYear: AcademicYear;

  /** `Q1`…`Q4` or `S1`/`S2`. */
  @Column({ type: 'varchar', length: 10 })
  name: string;

  @Column({ type: 'smallint' })
  sequence: number;

  @Column({ type: 'date' })
  startDate: string;

  @Column({ type: 'date' })
  endDate: string;

  @Column({ type: 'boolean', default: false })
  locked: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  lockedAt: Date | null;
}
