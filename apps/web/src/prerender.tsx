/* eslint-disable react-refresh/only-export-components -- a build-time entry, never hot-reloaded */
import { renderToString } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StaticRouter } from 'react-router-dom';
import { AuthProvider } from '@/lib/auth';
import { I18nProvider } from '@/i18n';
import { storeLanguage } from '@/i18n/language';
import { qk } from '@/queries/keys';
import { MarketingPage } from '@/pages/MarketingPage';
import type { MarketingRoute } from '@/seo/site';

/**
 * Build-time entry, not part of the app bundle: `vite build --ssr` compiles it
 * and `scripts/prerender.mjs` writes one HTML file per public page.
 *
 * Most crawlers — Yandex's, and the ones behind ChatGPT, Claude and
 * Perplexity — run no JavaScript, so an empty `<div id="root">` is an empty
 * page to them. Each public page is therefore rendered here, with the same
 * components and providers as in the browser, for a visitor who is signed
 * out. The browser then renders the same page over it (`main.tsx`).
 */
export function renderPage(route: MarketingRoute): string {
  storeLanguage(route.lang);
  const client = new QueryClient();
  // Signed out, already answered: nothing waits on /auth/me.
  client.setQueryData(qk.me, null);
  return renderToString(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <I18nProvider>
          <StaticRouter location={route.path}>
            <MarketingPage route={route} />
          </StaticRouter>
        </I18nProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

export { MARKETING_ROUTES } from '@/seo/site';
export { headTags, pageTitle, sitemapXml } from '@/seo/head';
