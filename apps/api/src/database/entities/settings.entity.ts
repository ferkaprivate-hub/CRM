import { Column, Entity } from 'typeorm';
import { TimestampedOrgOwnedEntity } from './base.entity';

/**
 * Per-organization configuration. Exactly one row per organization.
 *
 * The old table used a manually assigned random integer id
 * (`Math.floor(Math.random() * 1000000) + 2`) with no uniqueness per org, so
 * two collided settings rows were a coin flip away. Here the primary key is a
 * uuid and `organizationId` carries a UNIQUE constraint, which makes "one row
 * per org" a database guarantee rather than a convention.
 *
 * `paymentMethods` is the authoritative vocabulary for `Payment.paymentMethod`.
 * That validation lives in the service, not a DB CHECK, precisely because this
 * list is org-configurable data — the old CHECK constraint rejected `'bank'`
 * even though the default settings seeded it.
 */
@Entity('settings')
export class Settings extends TimestampedOrgOwnedEntity {
  // `organization_id` is inherited. Its UNIQUE constraint — the thing that
  // makes "exactly one row per organization" real — is added by the constraints
  // migration rather than declared here: redeclaring the inherited column to
  // hang an index off it makes TypeORM emit two indexes with the same
  // generated name, and the second CREATE fails.

  @Column({ type: 'text', array: true, default: () => `'{}'::text[]` })
  paymentMethods: string[];

  @Column({ type: 'text', array: true, default: () => `'{}'::text[]` })
  groupLevels: string[];

  @Column({ type: 'text', array: true, default: () => `'{}'::text[]` })
  subjects: string[];

  /** Private schools: timetable days, ISO numbers (1 = Monday). Mon–Sat by default. */
  @Column({ type: 'smallint', array: true, default: () => `'{1,2,3,4,5,6}'::smallint[]` })
  workingDays: number[];
}
