import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import type { Gender, StudentStatus } from '@edu/contracts';
import { TimestampedOrgOwnedEntity } from './base.entity';
import { Office } from './office.entity';

@Entity('students')
export class Student extends TimestampedOrgOwnedEntity {
  @Column({ type: 'varchar', length: 100 })
  firstName: string;

  @Column({ type: 'varchar', length: 100 })
  lastName: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  email: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  phone: string | null;

  /** Calendar fact, kept as `YYYY-MM-DD` — never a timestamp. */
  @Column({ type: 'date', nullable: true })
  dateOfBirth: string | null;

  @Column({ type: 'varchar', length: 10, nullable: true })
  gender: Gender | null;

  @Column({ type: 'text', nullable: true })
  address: string | null;

  @Column({ type: 'varchar', length: 200, nullable: true })
  guardianName: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  guardianPhone: string | null;

  @Index()
  @Column({ type: 'varchar', length: 20, default: 'active' })
  status: StudentStatus;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ type: 'uuid', nullable: true })
  officeId: string | null;

  @ManyToOne(() => Office, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'office_id' })
  office: Office | null;

  @Column({ type: 'text', array: true, default: () => `'{}'::text[]` })
  subjects: string[];

  /** Per-organization running number, shown as ST-000123. Assigned on create. */
  @Column({ type: 'integer' })
  studentNumber: number;

  @Column({ type: 'varchar', length: 500, nullable: true })
  photoUrl: string | null;
}
