import {
  Column,
  CreateDateColumn,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { Organization } from './organization.entity';

/** Every table gets a uuid primary key and a creation timestamp. */
export abstract class BaseEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}

export abstract class TimestampedEntity extends BaseEntity {
  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}

/**
 * Base class for every tenant-owned table.
 *
 * This exists to be a *nominal type*, not just shared columns: the tenant
 * repository is declared as `TenantRepository<T extends OrgOwnedEntity>`, so
 * the compiler — not a code reviewer — is what tells you an entity still needs
 * org scoping. Anything extending this is guaranteed to have the column that
 * the runtime subscriber, the RLS policies and the composite foreign keys all
 * key off.
 *
 * `organizationId` is NOT nullable here. In the pre-rewrite schema it was
 * nullable on several tables and absent entirely on `enrollments`, `discounts`
 * and `student_discounts`, which is precisely how those tables ended up
 * readable across tenants.
 */
export abstract class OrgOwnedEntity extends BaseEntity {
  @Index()
  @Column({ type: 'uuid' })
  organizationId: string;

  // String-form target, not `() => Organization`. Every org-owned entity
  // imports this base class and `Organization` extends it too, so a value
  // import here would be a require cycle — which surfaces at load time as
  // "Class extends value undefined", not as a helpful error.
  @ManyToOne('Organization', { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'organization_id' })
  organization: Organization;
}

export abstract class TimestampedOrgOwnedEntity extends OrgOwnedEntity {
  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
