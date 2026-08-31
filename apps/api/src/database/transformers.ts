import type { ValueTransformer } from 'typeorm';

/**
 * `numeric`/`decimal` columns come back from `pg` as **strings**, because a
 * Postgres numeric can hold values a JS double cannot represent exactly.
 *
 * Without this transformer `total + payment.amount` silently concatenates
 * ("1000" + "500" = "1000500") instead of adding, which is the single easiest
 * way to corrupt money in this codebase.
 *
 * IMPORTANT: transformers are applied by the entity mapper only. They do NOT
 * run for `getRawOne()` / `getRawMany()` / `query()`, so every aggregate must
 * still coerce explicitly — see `toNumber` below.
 */
export const NumericTransformer: ValueTransformer = {
  to(value: number | null | undefined): number | null {
    return value === null || value === undefined ? null : value;
  },
  from(value: string | number | null): number | null {
    if (value === null || value === undefined) return null;
    return typeof value === 'number' ? value : Number(value);
  },
};

/**
 * Coerce a raw-query scalar to a number.
 *
 * Use this on every `getRawOne`/`getRawMany` value that came from a `SUM`,
 * `COUNT`, `AVG` or a numeric column. `SUM` over zero rows returns SQL NULL,
 * so the `?? 0` is load-bearing, not defensive noise.
 */
export function toNumber(value: unknown): number {
  if (value === null || value === undefined) return 0;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}
