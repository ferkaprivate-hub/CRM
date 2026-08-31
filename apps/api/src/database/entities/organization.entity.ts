import { Column, Entity, Index, OneToMany } from 'typeorm';
import type { OrgStatus, OrgType } from '@edu/contracts';
import { TimestampedEntity } from './base.entity';
import type { User } from './user.entity';

@Entity('organizations')
export class Organization extends TimestampedEntity {
  @Column({ type: 'varchar', length: 200 })
  name: string;

  @Column({ type: 'varchar', length: 30 })
  type: OrgType;

  @Column({ type: 'varchar', length: 20, nullable: true })
  phone: string | null;

  @Index()
  @Column({ type: 'varchar', length: 20, default: 'active' })
  status: OrgStatus;

  // String-form relation target: the concrete class would be a require cycle
  // (organization -> user -> base -> organization).
  @OneToMany('User', 'organization')
  users: User[];
}
