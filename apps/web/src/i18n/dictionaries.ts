import type { Language } from '@edu/contracts';
import { en, type Dictionary } from './en';
import { ru } from './ru';
import { uz } from './uz';

export const DICTIONARIES: Record<Language, Dictionary> = { en, ru, uz };

/** A language's dictionary outside the provider: for a screen drawn before the app (`TelegramWebNote`). */
export function dictionaryFor(lang: Language): Dictionary {
  return DICTIONARIES[lang];
}
