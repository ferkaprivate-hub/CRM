import { Column, Entity, OneToMany } from 'typeorm';
import type { AcademicYearStatus, PeriodType } from '@edu/contracts';
import { TimestampedOrgOwnedEntity } from './base.entity';
import { GradingPeriod } from './grading-period.entity';

/**
 * A school year, e.g. 2026–2027. Everything academic hangs off one: classes,
 * curriculum, the timetable, grades and every Tabel.
 */
@Entity('academic_years')
export class AcademicYear extends TimestampedOrgOwnedEntity {
  @Column({ type: 'varchar', length: 50 })
  name: string;

  @Column({ type: 'date' })
  startDate: string;

  @Column({ type: 'date' })
  endDate: string;

  /** Fixed once the year exists: its grading periods are built from it. */
  @Column({ type: 'varchar', length: 20 })
  periodType: PeriodType;

  @Column({ type: 'varchar', length: 20, default: 'planned' })
  status: AcademicYearStatus;

  @OneToMany(() => GradingPeriod, (p) => p.academicYear)
  periods: GradingPeriod[];
}
