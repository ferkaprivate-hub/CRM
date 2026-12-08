import { Column, Entity, JoinColumn, ManyToOne, OneToMany } from 'typeorm';
import type { ActorType, SalaryType } from '@edu/contracts';
import { TimestampedOrgOwnedEntity } from './base.entity';
import { NumericTransformer } from '../transformers';
import type { Teacher } from './teacher.entity';

/**
 * Teacher salaries — course centres only (see the "Teacher salaries" section of
 * CLAUDE.md). Amounts and a teacher's tariff are dated by month: each row says
 * "from this month on", so a change never rewrites a month before it. A month's
 * pay is never stored; `@edu/finance` works it out on every read.
 */

/**
 * A centre's named tariff of one type ("Per lesson · Standard"). The type never
 * changes after creation. A tariff named only by past months is archived rather
 * than deleted, so those months still compute and show its name.
 */
@Entity('salary_tariffs')
export class SalaryTariff extends TimestampedOrgOwnedEntity {
  @Column({ type: 'varchar', length: 20 })
  type: SalaryType;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'timestamptz', nullable: true })
  archivedAt: Date | null;

  @OneToMany('SalaryTariffRate', (rate: SalaryTariffRate) => rate.tariff)
  rates: SalaryTariffRate[];
}

/** A tariff's amount from a month on (`from_month` is always the 1st). */
@Entity('salary_tariff_rates')
export class SalaryTariffRate extends TimestampedOrgOwnedEntity {
  @Column({ type: 'uuid' })
  tariffId: string;

  @ManyToOne(() => SalaryTariff, (tariff) => tariff.rates, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'tariff_id' })
  tariff: SalaryTariff;

  @Column({ type: 'date' })
  fromMonth: string;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: NumericTransformer })
  amount: number;
}

/** A teacher's tariff from a month on; a null tariff takes them off any. */
@Entity('teacher_salary_terms')
export class TeacherSalaryTerm extends TimestampedOrgOwnedEntity {
  @Column({ type: 'uuid' })
  teacherId: string;

  @ManyToOne('Teacher', { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'teacher_id' })
  teacher: Teacher;

  @Column({ type: 'date' })
  fromMonth: string;

  @Column({ type: 'uuid', nullable: true })
  tariffId: string | null;

  @ManyToOne(() => SalaryTariff, { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({ name: 'tariff_id' })
  tariff: SalaryTariff | null;

  @Column({ type: 'varchar', length: 10 })
  setByType: ActorType;

  @Column({ type: 'uuid' })
  setById: string;
}

/**
 * Money handed to a teacher for a month. Never deleted: a wrong payout is
 * cancelled (`cancelled_at`) and kept. Apart from Expenses — it creates no
 * Expenses row and does not change the month's profit (the owner's decision).
 */
@Entity('salary_payouts')
export class SalaryPayout extends TimestampedOrgOwnedEntity {
  @Column({ type: 'uuid' })
  teacherId: string;

  @ManyToOne('Teacher', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'teacher_id' })
  teacher: Teacher;

  /** The month paid for, always the 1st. */
  @Column({ type: 'date' })
  month: string;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: NumericTransformer })
  amount: number;

  /** The day the money was handed over. */
  @Column({ type: 'date' })
  paidOn: string;

  @Column({ type: 'varchar', length: 30, nullable: true })
  paymentMethod: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  notes: string | null;

  @Column({ type: 'varchar', length: 10 })
  recordedByType: ActorType;

  @Column({ type: 'uuid' })
  recordedById: string;

  @Column({ type: 'timestamptz', nullable: true })
  cancelledAt: Date | null;

  @Column({ type: 'varchar', length: 10, nullable: true })
  cancelledByType: ActorType | null;

  @Column({ type: 'uuid', nullable: true })
  cancelledById: string | null;

  @Column({ type: 'varchar', length: 300, nullable: true })
  cancelReason: string | null;
}

/**
 * One stretch of a teacher's work: leaving ends the open row, coming back opens
 * a new one, so a month in an earlier stretch keeps its days. A monthly salary
 * is pro-rated by these.
 */
@Entity('teacher_work_periods')
export class TeacherWorkPeriod extends TimestampedOrgOwnedEntity {
  @Column({ type: 'uuid' })
  teacherId: string;

  @ManyToOne('Teacher', (teacher: Teacher) => teacher.workPeriods, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'teacher_id' })
  teacher: Teacher;

  @Column({ type: 'date' })
  startedOn: string;

  @Column({ type: 'date', nullable: true })
  endedOn: string | null;
}
