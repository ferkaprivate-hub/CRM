import { Column, Entity, Index } from 'typeorm';
import type { ExpenseCategory } from '@edu/contracts';
import { TimestampedOrgOwnedEntity } from './base.entity';
import { NumericTransformer } from '../transformers';

@Entity('expenses')
export class Expense extends TimestampedOrgOwnedEntity {
  @Index()
  @Column({ type: 'varchar', length: 30, default: 'other' })
  category: ExpenseCategory;

  @Column({ type: 'text' })
  description: string;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 2,
    default: 0,
    transformer: NumericTransformer,
  })
  amount: number;

  @Index()
  @Column({ type: 'date' })
  expenseDate: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  vendor: string | null;
}
