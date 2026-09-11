/**
 * Small text helpers the dictionaries and pages share.
 */

/**
 * Russian plural form: 1 ученик, 2 ученика, 5 учеников, 21 ученик, 11 учеников.
 * English needs only one/many and Uzbek does not inflect after a numeral, so
 * those dictionaries do not call this.
 */
export function ruPlural(n: number, one: string, few: string, many: string): string {
  const mod10 = Math.abs(n) % 10;
  const mod100 = Math.abs(n) % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

/** Fill `{name}` placeholders. Unknown placeholders are left visible, not blanked. */
export function interpolate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) =>
    values[key] === undefined ? whole : String(values[key]),
  );
}

/**
 * Translate a stored code (a status, a payment method…) when the dictionary
 * knows it, and show it as-is when it does not — an organization's own custom
 * payment type or group level is its data, not our vocabulary.
 */
export function labelOf(map: Record<string, string>, code: string | null | undefined): string {
  if (!code) return '—';
  return map[code] ?? code;
}
