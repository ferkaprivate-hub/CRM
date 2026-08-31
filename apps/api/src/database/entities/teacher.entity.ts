import { Column, Entity, Index } from 'typeorm';
import type { TeacherStatus } from '@edu/contracts';
import { TimestampedOrgOwnedEntity } from './base.entity';

/**
 * The old table carried both a scalar `subject` and a `subjects` array, which
 * drifted apart. Only the array survives.
 */
@Entity('teachers')
export class Teacher extends TimestampedOrgOwnedEntity {
  @Column({ type: 'varchar', length: 100 })
  firstName: string;

  @Column({ type: 'varchar', length: 100 })
  lastName: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  email: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  phone: string | null;

  @Column({ type: 'text', array: true, default: () => `'{}'::text[]` })
  subjects: string[];

  @Index()
  @Column({ type: 'varchar', length: 20, default: 'active' })
  status: TeacherStatus;

  @Column({ type: 'text', nullable: true })
  notes: string | null;
}
