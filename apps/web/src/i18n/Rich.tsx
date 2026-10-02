import { Fragment, type ReactNode } from 'react';

/**
 * A translated sentence with markup inside it, e.g.
 * `We’ll send your password to {phone}` with the phone in bold.
 *
 * Word order differs between languages, so the sentence cannot be glued
 * together from fragments in the component — the translator places `{phone}`
 * wherever the grammar needs it, and this fills the slot with a node.
 */
export function Rich({ template, values }: { template: string; values: Record<string, ReactNode> }) {
  const parts = template.split(/\{(\w+)\}/g);
  return (
    <>
      {parts.map((part, i) =>
        // Odd indexes are the captured placeholder names.
        i % 2 === 1 ? <Fragment key={i}>{values[part] ?? `{${part}}`}</Fragment> : <Fragment key={i}>{part}</Fragment>,
      )}
    </>
  );
}
