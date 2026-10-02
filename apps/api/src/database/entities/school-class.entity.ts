import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import { TimestampedOrgOwnedEntity } from './base.entity';
import type { AcademicYear } from './academic-year.entity';
import type { Teacher } from './teacher.entity';

/** A class such as 7-A: one academic year, one grade level, one section. */
@Entity('classes')
export class SchoolClass extends TimestampedOrgOwnedEntity {
  @Column({ type: 'uuid' })
  academicYearId: string;

  @ManyToOne('AcademicYear', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'academic_year_id' })
  academicYear: AcademicYear;

  @Column({ type: 'smallint' })
  gradeLevel: number;

  @Column({ type: 'varchar', length: 10 })
  section: string;

  @Column({ type: 'uuid', nullable: true })
  classTeacherId: string | null;

  @ManyToOne('Teacher', { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'class_teacher_id' })
  classTeacher: Teacher | null;
}
