import { Column, Entity, Index, JoinColumn, ManyToOne, OneToMany } from 'typeorm';
import type { TeacherStatus } from '@edu/contracts';
import { TimestampedOrgOwnedEntity } from './base.entity';
import type { User } from './user.entity';
import type { TeacherWorkPeriod } from './salary.entity';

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

  /**
   * Private schools: the teacher's own sign-in (`users.role = 'teacher'`).
   * Null until an administrator creates one.
   */
  @Column({ type: 'uuid', nullable: true })
  userId: string | null;

  @ManyToOne('User', { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'user_id' })
  user: User | null;

  /**
   * When the teacher worked here: leaving ends a period, coming back opens a
   * new one. Kept by `TeachersService`; a monthly salary is pro-rated by them.
   */
  @OneToMany('TeacherWorkPeriod', (period: TeacherWorkPeriod) => period.teacher)
  workPeriods?: TeacherWorkPeriod[];
}
