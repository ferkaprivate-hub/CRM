import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Language } from '@edu/contracts';
import { authApi, type Me } from '@/api/auth';
import { useAuth } from '@/lib/auth';
import { qk } from '@/queries/keys';
import { en, type Dictionary } from './en';

export type { Dictionary } from './en';
import { currentLanguage, storeLanguage } from './language';
import { ru } from './ru';
import { uz } from './uz';

const DICTIONARIES: Record<Language, Dictionary> = { en, ru, uz };

interface I18nContextValue {
  lang: Language;
  t: Dictionary;
  /** Switch the interface; saved to the account when someone is signed in. */
  setLanguage: (next: Language) => void;
}

const I18nContext = createContext<I18nContextValue | undefined>(undefined);

/**
 * Interface language.
 *
 * Precedence: the signed-in account's saved choice, then this browser's last
 * choice, then the browser's own language. A choice made while signed out (on
 * the landing or login page) is remembered in the browser only; one made while
 * signed in is also saved to the account, so it follows the person to every
 * device.
 */
export function I18nProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const { user } = useAuth();
  const [lang, setLang] = useState<Language>(currentLanguage);
  const langRef = useRef(lang);

  const applyLanguage = useCallback((next: Language) => {
    storeLanguage(next);
    langRef.current = next;
    setLang(next);
  }, []);

  // Adopt the account's language when a session resolves — on sign-in, or on
  // a device that has never seen this person before.
  const accountLanguage = user?.language ?? null;
  useEffect(() => {
    if (accountLanguage && accountLanguage !== langRef.current) applyLanguage(accountLanguage);
  }, [accountLanguage, applyLanguage]);

  const signedIn = Boolean(user);
  const setLanguage = useCallback(
    (next: Language) => {
      applyLanguage(next);
      if (!signedIn) return;
      // Written straight into the session query, so the effect above sees the
      // new value instead of flipping the screen back to the old one.
      client.setQueryData<Me | null>(qk.me, (me) => (me ? { ...me, language: next } : me));
      authApi.updateMe({ language: next }).catch(() => {
        // Not worth interrupting anyone over: the switch already happened on
        // screen and is remembered in this browser. Only other devices miss it.
      });
    },
    [applyLanguage, client, signedIn],
  );

  const value = useMemo<I18nContextValue>(
    () => ({ lang, t: DICTIONARIES[lang], setLanguage }),
    [lang, setLanguage],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside an I18nProvider');
  return ctx;
}
