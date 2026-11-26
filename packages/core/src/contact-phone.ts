import { parsePhoneNumberFromString as parseStrict } from 'libphonenumber-js/max';
import { parsePhoneNumberFromString as parseForDisplay } from 'libphonenumber-js/min';

/**
 * Contact numbers — a student's own and their guardian's (the owner's decision
 * of 2026-11-26): typed with `+` and the country code, checked strictly for
 * that country, stored as E.164 (`+998901234567`), and shown spaced the way
 * that country writes them (`+998 90 123 45 67`, `+7 912 345-67-89`).
 *
 * Not the sign-in phone: logins stay Uzbek-only and go through
 * `normalizePhone`, which both sides must agree on byte for byte. A contact
 * number is only ever checked by the server, so the full metadata lives there;
 * the browser formats with the small set.
 */
export function parseContactPhone(value: string): string | null {
  const typed = value.trim();
  if (!typed.startsWith('+')) return null;
  const phone = parseStrict(typed);
  return phone?.isValid() ? phone.number : null;
}

/**
 * A stored contact number, spaced for its country. Anything that does not
 * parse — numbers saved before the rule, which stay until edited — is shown
 * exactly as it was typed.
 */
export function formatContactPhone(value: string | null | undefined): string {
  if (!value) return '';
  const phone = value.startsWith('+') ? parseForDisplay(value) : undefined;
  return phone ? phone.formatInternational() : value;
}
