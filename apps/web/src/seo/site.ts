import type { Language } from '@edu/contracts';

/**
 * The public, indexable pages: one list that the router, the build-time
 * prerender and the sitemap all read, so a page cannot exist in one and be
 * missing from another.
 *
 * Every page has its own address per language — search engines index a URL in
 * one language, and hreflang tells them which address to show to whom. Uzbek
 * is the unprefixed default; Russian and English live under /ru and /en.
 */

export const SITE_ORIGIN = 'https://eduway.uz';
export const DEFAULT_LANGUAGE: Language = 'uz';

/** Uzbek first: it is the default, and `x-default` points at it. */
export const SEO_LANGUAGES: readonly Language[] = ['uz', 'ru', 'en'];

export type MarketingPageId = 'home' | 'schools';

const PATHS: Record<MarketingPageId, Record<Language, string>> = {
  home: { uz: '/', ru: '/ru', en: '/en' },
  schools: { uz: '/xususiy-maktablar', ru: '/ru/chastnye-shkoly', en: '/en/private-schools' },
};

export interface MarketingRoute {
  page: MarketingPageId;
  lang: Language;
  path: string;
}

export const MARKETING_ROUTES: readonly MarketingRoute[] = (Object.keys(PATHS) as MarketingPageId[]).flatMap((page) =>
  SEO_LANGUAGES.map((lang) => ({ page, lang, path: PATHS[page][lang] })),
);

export function marketingPath(page: MarketingPageId, lang: Language): string {
  return PATHS[page][lang];
}

/** The canonical address: the site root keeps its slash, every other page has none. */
export function absoluteUrl(path: string): string {
  return path === '/' ? `${SITE_ORIGIN}/` : `${SITE_ORIGIN}${path}`;
}

/** The link-preview image for a language (1200×630, in `public/`). */
export function ogImage(lang: Language): string {
  return `${SITE_ORIGIN}/og-${lang}.png`;
}
