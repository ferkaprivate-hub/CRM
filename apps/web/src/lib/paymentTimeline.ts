/**
 * Re-exports of the shared billing engine, kept at the old import path so the
 * components that render a timeline did not all have to change at once.
 *
 * The engine itself now lives in `@edu/finance` and runs on the server; the
 * browser mostly receives `MonthEntry[]` from the API rather than computing it.
 * `summarizeTimeline` stays useful client-side for summing whatever subset of
 * months a screen happens to be showing.
 */
export {
  buildPaymentTimeline,
  computeDiscountAmount,
  resolveBaseFee,
  summarizeTimeline,
  MAX_TIMELINE_MONTHS,
} from '@edu/finance';

export type { MonthEntry, MonthStatus, TimelineSummary } from '@edu/contracts';

/** `2026-08` -> `Aug 26`. Formatting is the browser's job, not the server's. */
export function shortMonthLabel(key: string): string {
  return new Date(`${key}-01T00:00:00`).toLocaleDateString('en-US', {
    month: 'short',
    year: '2-digit',
  });
}

/** `2026-08` -> `August 2026`. */
export function monthLabel(key: string): string {
  return new Date(`${key}-01T00:00:00`).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
  });
}
