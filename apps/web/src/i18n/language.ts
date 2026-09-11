import { isLanguage, type Language } from '@edu/contracts';

/**
 * The language on screen, readable outside React.
 *
 * Kept free of React and of the API layer on purpose: `http.ts` reads it to send
 * `Accept-Language` (so the API answers errors in kind), and the format helpers
 * read it for month names and digit grouping. Importing the provider from
 * there would be a cycle — the provider talks to the API.
 */

export const LANGUAGE_OPTIONS: { code: Language; label: string; short: string }[] = [
  { code: 'uz', label: 'O‘zbekcha', short: 'UZ' },
  { code: 'ru', label: 'Русский', short: 'RU' },
  { code: 'en', label: 'English', short: 'EN' },
];

/** Intl locale per language — month names, digit grouping, date order. */
export const INTL_LOCALES: Record<Language, string> = {
  uz: 'uz-Latn-UZ',
  ru: 'ru-RU',
  en: 'en-US',
};

const STORAGE_KEY = 'lang';
/** Where the landing page kept its choice before the whole app was translated. */
const LEGACY_STORAGE_KEY = 'landingLang';

function readStored(): Language | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
    return isLanguage(stored) ? stored : null;
  } catch {
    return null;
  }
}

function fromBrowser(): Language {
  for (const tag of navigator.languages ?? [navigator.language]) {
    const primary = tag.toLowerCase().split('-')[0];
    if (isLanguage(primary)) return primary;
  }
  return 'en';
}

let current: Language = readStored() ?? fromBrowser();
document.documentElement.lang = current;

export function currentLanguage(): Language {
  return current;
}

export function currentLocale(): string {
  return INTL_LOCALES[current];
}

/** Only the provider calls this, always together with its own state. */
export function storeLanguage(next: Language): void {
  current = next;
  document.documentElement.lang = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // Private mode or blocked storage: the choice still holds for this visit.
  }
}
