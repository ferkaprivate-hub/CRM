import type { CSSProperties } from 'react';

/** A CSS string literal: quotes and backslashes escaped, one line. */
const cssString = (text: string) => `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\s+/g, ' ')}"`;

/**
 * The column names a `phone-cards` table shows beside each value on a phone
 * (see `index.css`): one entry per column, in the header's order, so the list
 * is the header itself; `null` for a column that needs no name. They travel
 * as `--pc-1`, `--pc-2`… on the table, and each cell's `::before` reads its
 * column's, so no cell has to repeat its header.
 */
export function phoneCardLabels(labels: ReadonlyArray<string | null | undefined>): CSSProperties {
  const vars: Record<string, string> = {};
  labels.forEach((label, index) => {
    vars[`--pc-${index + 1}`] = label ? cssString(label) : 'none';
  });
  return vars as CSSProperties;
}
