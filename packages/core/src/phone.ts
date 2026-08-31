/**
 * Phone normalization.
 *
 * The phone number is the login identity, so the browser and the API must
 * produce byte-identical output here — a single character of divergence means
 * the unique lookup misses and the user cannot log in. That is the whole reason
 * this lives in a shared package instead of being written twice, and why there
 * is exactly ONE normalizer rather than a pair that can drift apart.
 */

/** Uzbek numbers are `+998` followed by 9 national digits. */
const UZ_COUNTRY_CODE = '998';
const UZ_NATIONAL_DIGITS = 9;

/** Strip every character that is not a digit. */
export function phoneDigits(phone: string): string {
  return phone.replace(/[^0-9]/g, '');
}

/**
 * Canonical stored form of a phone number: E.164, digits only, `+` prefixed.
 *
 *   `901234567`         -> `+998901234567`   (national format is expanded)
 *   `998901234567`      -> `+998901234567`
 *   `+998 90 123 45 67` -> `+998901234567`
 *
 * The pre-rewrite code did NOT expand a bare 9-digit national number — it
 * produced `+901234567` — so the same person could end up with two different
 * identities depending on how they typed their number. The rewrite starts from
 * an empty database, so there are no accounts pinned to the old form and this
 * is simply the correct rule from here on.
 *
 * Anything that is not 9 digits is returned as `+<digits>` rather than being
 * rejected, so foreign contact numbers still round-trip unchanged.
 */
export function normalizePhone(phone: string): string {
  const digits = phoneDigits(phone);
  if (digits.length === UZ_NATIONAL_DIGITS) {
    return `+${UZ_COUNTRY_CODE}${digits}`;
  }
  return `+${digits}`;
}

/** True when the value normalizes to a well-formed Uzbek mobile number. */
export function isUzPhone(phone: string): boolean {
  const digits = phoneDigits(normalizePhone(phone));
  return (
    digits.startsWith(UZ_COUNTRY_CODE) &&
    digits.length === UZ_COUNTRY_CODE.length + UZ_NATIONAL_DIGITS
  );
}

/** `+998901234567` -> `+998 90 123 45 67`. Non-UZ input is returned unchanged. */
export function formatPhone(phone: string): string {
  if (!isUzPhone(phone)) return phone;
  const n = phoneDigits(normalizePhone(phone)).slice(UZ_COUNTRY_CODE.length);
  return `+${UZ_COUNTRY_CODE} ${n.slice(0, 2)} ${n.slice(2, 5)} ${n.slice(5, 7)} ${n.slice(7, 9)}`;
}
