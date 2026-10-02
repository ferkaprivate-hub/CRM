import { Column, Entity } from 'typeorm';
import { OrgOwnedEntity } from './base.entity';

/** A student leaving the school — the record stays; this says when and why. */
@Entity('student_exits')
export class StudentExit extends OrgOwnedEntity {
  @Column({ type: 'uuid' })
  studentId: string;

  @Column({ type: 'date' })
  exitDate: string;

  @Column({ type: 'text', nullable: true })
  reason: string | null;

  @Column({ type: 'varchar', length: 200, nullable: true })
  destinationSchool: string | null;
}
