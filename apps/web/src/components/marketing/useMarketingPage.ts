import { useCallback, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Language } from '@edu/contracts';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/i18n';
import { storedLanguage } from '@/i18n/language';
import { usePageVisit } from '@/hooks/usePageVisit';
import { pageDescription, pageTitle } from '@/seo/head';
import { DEFAULT_LANGUAGE, absoluteUrl, marketingPath, type MarketingPageId } from '@/seo/site';

/** True until the first public page of this visit has mounted. */
let arrivingOnThisLoad = true;

/**
 * Behaviour shared by the public pages, which each have one address per
 * language (`@/seo/site`).
 *
 * - The page's language is its address, never the browser's: `/ru` is always
 *   Russian, so what a search engine indexed is what a visitor sees.
 * - Arriving on an unprefixed (Uzbek) address with a language chosen before
 *   moves to that language's address — on arrival only, so Back still works.
 *   Crawlers keep no storage between pages, so they never move.
 * - Otherwise the page's language becomes the signed-out visitor's language,
 *   so the sign-in page they continue to reads the same. A signed-in account
 *   keeps its own; merely opening a page never rewrites it.
 * - Title, description, canonical and `<html lang>` follow the page when the
 *   visitor moves between pages without a reload; the prerendered file already
 *   carries them for the first load.
 */
export function useMarketingPage(page: MarketingPageId, pageLang: Language) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { lang, setLanguage } = useI18n();
  const path = marketingPath(page, pageLang);
  // Read during render, so both of StrictMode's effect runs see the same answer.
  const arriving = useRef(arrivingOnThisLoad);
  // Set once the visitor picks a language here: the link is already taking them
  // to that address, so this page must not redirect or re-adopt on the way out.
  const chosen = useRef(false);
  usePageVisit(path);

  useEffect(() => {
    arrivingOnThisLoad = false;
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const previous = { title: document.title, lang: root.lang };
    document.title = pageTitle(page, pageLang);
    setHeadTag('meta[name="description"]', () => Object.assign(document.createElement('meta'), { name: 'description' }), (el) => {
      (el as HTMLMetaElement).content = pageDescription(page, pageLang);
    });
    setHeadTag('link[rel="canonical"]', () => Object.assign(document.createElement('link'), { rel: 'canonical' }), (el) => {
      (el as HTMLLinkElement).href = absoluteUrl(path);
    });
    root.lang = pageLang;
    root.classList.add('scroll-smooth');
    return () => {
      document.title = previous.title;
      root.lang = previous.lang;
      root.classList.remove('scroll-smooth');
    };
  }, [page, pageLang, path]);

  useEffect(() => {
    if (chosen.current) return;
    const remembered = storedLanguage();
    if (arriving.current && pageLang === DEFAULT_LANGUAGE && remembered && remembered !== pageLang) {
      navigate(marketingPath(page, remembered), { replace: true });
      return;
    }
    if (!user && lang !== pageLang) setLanguage(pageLang);
  }, [lang, navigate, page, pageLang, setLanguage, user]);

  /** The header's language links go to that address themselves; this remembers the choice. */
  const chooseLanguage = useCallback(
    (next: Language) => {
      chosen.current = true;
      setLanguage(next);
    },
    [setLanguage],
  );

  return { chooseLanguage };
}

function setHeadTag(selector: string, create: () => HTMLElement, update: (el: HTMLElement) => void): void {
  const el = document.head.querySelector<HTMLElement>(selector) ?? document.head.appendChild(create());
  update(el);
}
