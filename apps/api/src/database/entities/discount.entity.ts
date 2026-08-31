import { Column, Entity } from 'typeorm';
import type { DiscountType } from '@edu/contracts';
import { TimestampedOrgOwnedEntity } from './base.entity';
import { NumericTransformer } from '../transformers';

/**
 * A reusable discount definition. Like `enrollments`, the old table had no
 * `organization_id`, so every org saw every other org's discounts.
 *
 * A CHECK added in the constraints migration keeps `percent` values inside
 * 0..100 — the old schema happily stored a 500% discount.
 */
@Entity('discounts')
export class Discount extends TimestampedOrgOwnedEntity {
  @Column({ type: 'varchar', length: 200 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'varchar', length: 20 })
  type: DiscountType;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 2,
    default: 0,
    transformer: NumericTransformer,
  })
  value: number;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;
}
