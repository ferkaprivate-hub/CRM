import { Column, Entity } from 'typeorm';
import { TimestampedOrgOwnedEntity } from './base.entity';

@Entity('offices')
export class Office extends TimestampedOrgOwnedEntity {
  @Column({ type: 'varchar', length: 200 })
  name: string;

  @Column({ type: 'text', nullable: true })
  address: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  phone: string | null;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;
}
