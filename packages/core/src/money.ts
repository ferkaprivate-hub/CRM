/**
 * Money helpers.
 *
 * Amounts are stored as Postgres `numeric` and the `pg` driver hands those back
 * as *strings*. Without an explicit conversion `total + row.amount` silently
 * concatenates instead of adding, which is the single easiest way to corrupt a
 * balance. Every value crossing the driver boundary goes through `toAmount`.
 *
 * Note that TypeORM column transformers do NOT apply to `getRawOne` /
 * `getRawMany`, so aggregate query results must call this explicitly.
 */

/** Coerce a `numeric` column value (string | number | null) to a number. */
export function toAmount(value: string | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

/** Sum a list of `numeric` column values safely. */
export function sumAmounts(values: Array<string | number | null | undefined>): number {
  return values.reduce<number>((total, v) => total + toAmount(v), 0);
}

/** Round to whole so'm — the currency has no subunit in practice here. */
export function roundAmount(value: number): number {
  return Math.round(value);
}
