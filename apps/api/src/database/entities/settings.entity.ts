import { Column, Entity } from 'typeorm';
import type { BillingType } from '@edu/contracts';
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

  /**
   * How a course centre bills every group (`BILLING_TYPES`): Oylik, the whole
   * month whatever day a student starts, or Kunlik, by the lessons on each
   * group's lesson days. One switch for the whole centre (the owner's
   * decision), changed only through `PUT /settings/billing-type`, which works
   * every recorded month out again. Always `monthly` at a private school.
   */
  @Column({ type: 'varchar', length: 10, default: 'monthly' })
  billingType: BillingType;

  /**
   * Course centres: when the debtors bot posts each group's list, `HH:MM` in
   * `APP_TIMEZONE`, and whether it posts by itself at all. One time for the
   * whole centre, set by its director from the bot or the profile window (the
   * owner's decisions of 2026-11-27).
   */
  @Column({ type: 'varchar', length: 5, default: '10:00' })
  debtorsTime: string;

  @Column({ type: 'boolean', default: true })
  debtorsAuto: boolean;

  /**
   * Course centres: whether a student with a late fee is stopped in that group
   * (the owner's decision of 2026-12-14: on for every centre). Changed with the
   * two below only through `PUT /settings/payment-stops`.
   */
  @Column({ type: 'boolean', default: true })
  paymentStopsEnabled: boolean;

  /** The first day anyone can be stopped; null until the night run works it out, or while it is off. */
  @Column({ type: 'date', nullable: true })
  paymentStopsFrom: string | null;

  /** Who is given the tasks; null = the director. */
  @Column({ type: 'uuid', nullable: true })
  paymentStopsAssigneeId: string | null;

  /** The day the centre was last gone through, so once is enough (`PaymentStopsSweep`). */
  @Column({ type: 'date', nullable: true })
  paymentStopsCheckedOn: string | null;

  /** Private schools: timetable days, ISO numbers (1 = Monday). Mon–Sat by default. */
  @Column({ type: 'smallint', array: true, default: () => `'{1,2,3,4,5,6}'::smallint[]` })
  workingDays: number[];
}
