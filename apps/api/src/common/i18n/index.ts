import { isLanguage, type Language } from '@edu/contracts';
import { MESSAGES, type MessageKey } from './messages';

export { MESSAGES, type MessageKey } from './messages';

export type MessageParams = Record<string, string | number>;

/**
 * What an exception carries when its message should reach the user in their
 * own language. Pass it straight to a Nest exception:
 *
 *     throw new ConflictException(msg('enrollment.duplicate'));
 *
 * `message` is the English text, so logs and anything else that reads
 * `exception.message` keep working unchanged; `AllExceptionsFilter` swaps it
 * for the caller's language on the way out.
 */
export interface LocalizedMessage {
  messageKey: MessageKey;
  params?: MessageParams;
  message: string;
}

export function msg(key: MessageKey, params?: MessageParams): LocalizedMessage {
  return { messageKey: key, params, message: translate('en', key, params) };
}

export function isLocalizedMessage(value: unknown): value is LocalizedMessage {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as LocalizedMessage).messageKey === 'string' &&
    (value as LocalizedMessage).messageKey in MESSAGES
  );
}

const NUMBER_LOCALES: Record<Language, string> = { uz: 'uz-UZ', ru: 'ru-RU', en: 'en-US' };

export function translate(lang: Language, key: MessageKey, params?: MessageParams): string {
  const template: string = MESSAGES[key][lang];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const value = params[name];
    if (value === undefined) return whole;
    // Money arrives as a number; group its digits the way the reader expects.
    return typeof value === 'number'
      ? new Intl.NumberFormat(NUMBER_LOCALES[lang]).format(value)
      : value;
  });
}

/**
 * Validation messages travel through class-validator as plain strings, so a
 * translatable one is encoded as `i18n:<key>` and decoded by the filter.
 */
const VALIDATION_PREFIX = 'i18n:';

export function validationMessage(key: MessageKey): string {
  return `${VALIDATION_PREFIX}${key}`;
}

export function decodeValidationMessage(text: string): MessageKey | null {
  if (!text.startsWith(VALIDATION_PREFIX)) return null;
  const key = text.slice(VALIDATION_PREFIX.length);
  return key in MESSAGES ? (key as MessageKey) : null;
}

/**
 * The caller's language, from `Accept-Language`.
 *
 * The web client sets that header itself to whatever the switcher shows, so
 * this is the language on screen — not merely the browser's preference.
 * Anything unrecognised falls back to English.
 */
export function languageFromHeader(header: string | string[] | undefined): Language {
  const raw = Array.isArray(header) ? header[0] : header;
  if (!raw) return 'en';
  for (const part of raw.split(',')) {
    const primary = part.split(';')[0]?.trim().split('-')[0]?.toLowerCase();
    if (isLanguage(primary)) return primary;
  }
  return 'en';
}
