import type { ActionLogDto } from '@edu/contracts';
import { formatCurrency, formatDayMonth, formatMonth } from '@/lib/format';
import { shortDay } from '@/lib/sessions';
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
  // A student row can describe a school action (a transfer, a Tabel) as well as
  // an ordinary edit, so those templates live under `<entity>_school`.
  let template = byEntity[log.entityType]?.[log.action] ?? byEntity[`${log.entityType}_school`]?.[log.action];
  if (!template) return log.description;

  const meta = log.metadata ?? {};
  const amount = Number(meta.amount);
  // A sum the server left out for this reader (a student's move, for someone
  // who may not see money) has its own sentence without it, `<action>_noSum`.
  const withoutSum = byEntity[log.entityType]?.[`${log.action}_noSum`];
  if (withoutSum && template.includes('{amount}') && !Number.isFinite(amount)) template = withoutSum;
  const month = typeof meta.month === 'string' ? meta.month : null;
  const discount = typeof meta.discountName === 'string' ? meta.discountName : null;
  // Dars and Imtihon are stored by code until a centre renames them.
  const builtinType = (t.lessonTypes.builtin as Record<string, string | undefined>)[String(meta.lessonTypeCode)];
  const name = builtinType ?? log.entityName ?? '';

  // Anything else the entry stored (class names, dates, a document number) is
  // available to the template as-is.
  const extras: Record<string, string> = {};
  for (const [key, value] of Object.entries(meta)) {
    if (typeof value === 'string' || typeof value === 'number') extras[key] = String(value);
    // A date is stored as a date, and weekdays as their numbers, so each reads
    // in the language on screen.
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) extras[key] = formatDayMonth(value);
    // A KPI or a penalty, in the words the Salaries pages use.
    if (key === 'kind' && typeof value === 'string') extras[key] = labelOf(t.salaries.adjustments.kinds, value);
    if (key === 'days') extras[key] = String(value).split(',').map((day) => shortDay(t, Number(day))).join(', ');
  }

  const needs = (slot: string) => template.includes(`{${slot}}`);
  if (needs('name') && !log.entityName) return log.description;
  if (needs('amount') && !Number.isFinite(amount)) return log.description;
  if (needs('month') && !month) return log.description;
  if (needs('discount') && !discount) return log.description;
  for (const slot of template.match(/\{(\w+)\}/g) ?? []) {
    const key = slot.slice(1, -1);
    if (['name', 'amount', 'month', 'discount'].includes(key)) continue;
    if (extras[key] === undefined) return log.description;
  }

  return interpolate(template, {
    ...extras,
    name,
    amount: Number.isFinite(amount) ? formatCurrency(amount) : '',
    month: month ? formatMonth(month.slice(0, 7)) : '',
    discount: discount ?? '',
  });
}

export function activityActionLabel(t: Dictionary, action: string): string {
  return labelOf(t.activity.actions, action);
}
