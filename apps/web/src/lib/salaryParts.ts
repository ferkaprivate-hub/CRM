import type { SalaryAdjustmentKind, SalaryRowDto } from '@edu/contracts';
import { formatCurrency } from './format';

/** The parts of a month's pay: salary + KPI − penalties. */
export type PayPartsRow = Pick<SalaryRowDto, 'salary' | 'kpi' | 'penalties'>;

/** Which way a sum goes: `+300 000 so‘m`, `−50 000 so‘m`. */
export const signed = (kind: SalaryAdjustmentKind, amount: number): string =>
  `${kind === 'kpi' ? '+' : '−'}${formatCurrency(amount)}`;

/** The penalties took more than there was, so the pay stopped at 0. */
export const isCapped = (row: PayPartsRow): boolean => (row.salary ?? 0) + row.kpi - row.penalties < 0;
