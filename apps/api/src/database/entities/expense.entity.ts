import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import type { ExpenseCategory } from '@edu/contracts';
import { TimestampedOrgOwnedEntity } from './base.entity';
import { NumericTransformer } from '../transformers';
import { Office } from './office.entity';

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

  /**
   * The branch the money was spent for. Null on everything from before
   * branches had expenses, and on what belongs to no single one: those count
   * only for all offices together. Deleting the branch leaves the expense.
   */
  @Column({ type: 'uuid', nullable: true })
  officeId: string | null;

  @ManyToOne(() => Office, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'office_id' })
  office: Office | null;
}
