import type { ActionLogDto } from '@edu/contracts';
import { formatCurrency, formatMonth } from '@/lib/format';
import type { Dictionary } from './en';
import { interpolate, labelOf } from './text';

/**
 * An activity-log entry in the reader's language.
 *
 * The server stores the English sentence plus the values it was built from
 * (`entityName`, and `metadata` for amounts, months and discount names), so the
 * sentence can be rebuilt in any language — and a Russian and an Uzbek user
 * reading the same log each see their own. Rows written before `metadata`
 * existed lack the payment figures; those fall back to the stored sentence
 * rather than showing a half-empty translation.
 */
export function describeActivity(
  t: Dictionary,
  log: Pick<ActionLogDto, 'entityType' | 'action' | 'entityName' | 'description' | 'metadata'>,
): string {
  const byEntity = t.activity.entries as Record<string, Record<string, string> | undefined>;
  const template = byEntity[log.entityType]?.[log.action];
  if (!template) return log.description;

  const meta = log.metadata ?? {};
  const amount = Number(meta.amount);
  const month = typeof meta.month === 'string' ? meta.month : null;
  const discount = typeof meta.discountName === 'string' ? meta.discountName : null;

  const needs = (slot: string) => template.includes(`{${slot}}`);
  if (needs('name') && !log.entityName) return log.description;
  if (needs('amount') && !Number.isFinite(amount)) return log.description;
  if (needs('month') && !month) return log.description;
  if (needs('discount') && !discount) return log.description;

  return interpolate(template, {
    name: log.entityName ?? '',
    amount: Number.isFinite(amount) ? formatCurrency(amount) : '',
    month: month ? formatMonth(month.slice(0, 7)) : '',
    discount: discount ?? '',
  });
}

export function activityActionLabel(t: Dictionary, action: string): string {
  return labelOf(t.activity.actions, action);
}
