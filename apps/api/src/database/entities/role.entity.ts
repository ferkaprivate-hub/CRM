import { Column, Entity } from 'typeorm';
import { TimestampedEntity, TimestampedOrgOwnedEntity } from './base.entity';

/**
 * A named set of permissions inside one organization. The director creates
 * them and gives each person one; see the Roles migration.
 */
@Entity('roles')
export class Role extends TimestampedOrgOwnedEntity {
  @Column({ type: 'varchar', length: 80 })
  name: string;

  /** `full_access` / `staff` / `teacher` for the ones made on upgrade, so the name can be translated. */
  @Column({ type: 'varchar', length: 30, nullable: true })
  code: string | null;

  @Column({ type: 'text', array: true, default: () => "'{}'" })
  permissions: string[];
}

/** The same, for the platform team. Not tenant-owned: the platform has no tenant. */
@Entity('admin_roles')
export class AdminRole extends TimestampedEntity {
  @Column({ type: 'varchar', length: 80 })
  name: string;

  @Column({ type: 'text', array: true, default: () => "'{}'" })
  permissions: string[];
}
