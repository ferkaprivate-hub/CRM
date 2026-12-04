import type { Language } from '@edu/contracts';
import { TELEGRAM_URL } from '@/components/marketing/links';
import { COPY } from '@/pages/Landing.copy';
import { SCHOOLS_COPY } from '@/pages/PrivateSchools.copy';
import {
  DEFAULT_LANGUAGE,
  MARKETING_ROUTES,
  SEO_LANGUAGES,
  SITE_ORIGIN,
  absoluteUrl,
  marketingPath,
  ogImage,
  type MarketingPageId,
  type MarketingRoute,
} from './site';

/**
 * What search engines and link previews read about each public page: the
 * `<head>` the prerender writes into its HTML file, and the sitemap.
 *
 * Pure strings and data — no React, no DOM — because it runs at build time in
 * Node as well as in the browser (`useMarketingPage` keeps the title,
 * description and canonical true across client-side navigation).
 */

const OG_LOCALE: Record<Language, string> = { uz: 'uz_UZ', ru: 'ru_RU', en: 'en_US' };

const ORG_ID = `${SITE_ORIGIN}/#organization`;
const SITE_ID = `${SITE_ORIGIN}/#website`;
const APP_ID = `${SITE_ORIGIN}/#software`;

export function pageTitle(page: MarketingPageId, lang: Language): string {
  return page === 'schools' ? SCHOOLS_COPY[lang].metaTitle : COPY[lang].metaTitle;
}

export function pageDescription(page: MarketingPageId, lang: Language): string {
  return page === 'schools' ? SCHOOLS_COPY[lang].metaDescription : COPY[lang].metaDescription;
}

function attr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Schema.org data, one graph per page. The organization, the site and the
 * product carry the same `@id` on every page, so search engines and AI
 * assistants see one EduWay rather than six. Only facts the page itself
 * states — no ratings or reviews we do not have.
 */
/**
 * EduWay calls itself an ERP (the owner's decision of 2026-12-02). "EduWay CRM"
 * stays as a second name only because people still search for a CRM.
 */
const ALTERNATE_NAMES = ['EduWay ERP', 'EduWay CRM'];

export function structuredData(route: MarketingRoute): object {
  const { page, lang } = route;
  const url = absoluteUrl(route.path);
  const homeUrl = absoluteUrl(marketingPath('home', lang));
  const features = [
    ...COPY[lang].features.items.map((item) => item.title),
    ...SCHOOLS_COPY[lang].academic.items.map((item) => item.title),
  ];

  const graph: object[] = [
    {
      '@type': 'Organization',
      '@id': ORG_ID,
      name: 'EduWay',
      alternateName: ALTERNATE_NAMES,
      url: `${SITE_ORIGIN}/`,
      logo: { '@type': 'ImageObject', url: `${SITE_ORIGIN}/logo.png`, width: 256, height: 256 },
      areaServed: { '@type': 'Country', name: 'Uzbekistan' },
      contactPoint: [
        {
          '@type': 'ContactPoint',
          contactType: 'customer support',
          url: TELEGRAM_URL,
          availableLanguage: ['uz', 'ru', 'en'],
        },
      ],
    },
    {
      '@type': 'WebSite',
      '@id': SITE_ID,
      url: `${SITE_ORIGIN}/`,
      name: 'EduWay',
      inLanguage: [...SEO_LANGUAGES],
      publisher: { '@id': ORG_ID },
    },
    {
      '@type': 'SoftwareApplication',
      '@id': APP_ID,
      name: 'EduWay',
      alternateName: ALTERNATE_NAMES,
      url: `${SITE_ORIGIN}/`,
      image: `${SITE_ORIGIN}/logo.png`,
      applicationCategory: 'BusinessApplication',
      applicationSubCategory: 'Education management',
      operatingSystem: 'Web',
      inLanguage: [...SEO_LANGUAGES],
      description: pageDescription('home', lang),
      featureList: features,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'UZS' },
      publisher: { '@id': ORG_ID },
    },
    {
      '@type': 'WebPage',
      '@id': `${url}#webpage`,
      url,
      name: pageTitle(page, lang),
      description: pageDescription(page, lang),
      inLanguage: lang,
      isPartOf: { '@id': SITE_ID },
      about: { '@id': APP_ID },
      primaryImageOfPage: ogImage(lang),
      ...(page === 'schools' ? { breadcrumb: { '@id': `${url}#breadcrumb` } } : {}),
    },
  ];

  if (page === 'schools') {
    graph.push({
      '@type': 'BreadcrumbList',
      '@id': `${url}#breadcrumb`,
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'EduWay', item: homeUrl },
        { '@type': 'ListItem', position: 2, name: SCHOOLS_COPY[lang].crumb, item: url },
      ],
    });
  }

  return { '@context': 'https://schema.org', '@graph': graph };
}

/** Everything the prerender puts in a page's `<head>` besides the `<title>`. */
export function headTags(route: MarketingRoute): string {
  const { page, lang } = route;
  const url = absoluteUrl(route.path);
  const title = attr(pageTitle(page, lang));
  const description = attr(pageDescription(page, lang));
  // `<` escaped so no text in the data can close the script element early.
  const jsonLd = JSON.stringify(structuredData(route)).replace(/</g, '\\u003c');

  return [
    `<meta name="description" content="${description}" />`,
    '<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />',
    `<link rel="canonical" href="${url}" />`,
    ...SEO_LANGUAGES.map(
      (l) => `<link rel="alternate" hreflang="${l}" href="${absoluteUrl(marketingPath(page, l))}" />`,
    ),
    `<link rel="alternate" hreflang="x-default" href="${absoluteUrl(marketingPath(page, DEFAULT_LANGUAGE))}" />`,
    '<meta property="og:type" content="website" />',
    '<meta property="og:site_name" content="EduWay" />',
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:image" content="${ogImage(lang)}" />`,
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    `<meta property="og:image:alt" content="${title}" />`,
    `<meta property="og:locale" content="${OG_LOCALE[lang]}" />`,
    ...SEO_LANGUAGES.filter((l) => l !== lang).map((l) => `<meta property="og:locale:alternate" content="${OG_LOCALE[l]}" />`),
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${title}" />`,
    `<meta name="twitter:description" content="${description}" />`,
    `<meta name="twitter:image" content="${ogImage(lang)}" />`,
    `<script type="application/ld+json">${jsonLd}</script>`,
  ].join('\n    ');
}

/**
 * Every public page in every language, each listing its translations. No
 * `lastmod`: it would change on every deploy whether the page did or not, and
 * search engines learn to ignore a date that always moves.
 */
export function sitemapXml(): string {
  const urls = MARKETING_ROUTES.map((route) => {
    const alternates = [
      ...SEO_LANGUAGES.map((l) => [l, absoluteUrl(marketingPath(route.page, l))] as const),
      ['x-default', absoluteUrl(marketingPath(route.page, DEFAULT_LANGUAGE))] as const,
    ].map(([hreflang, href]) => `    <xhtml:link rel="alternate" hreflang="${hreflang}" href="${href}"/>`);
    return ['  <url>', `    <loc>${absoluteUrl(route.path)}</loc>`, ...alternates, '  </url>'].join('\n');
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n');
}
