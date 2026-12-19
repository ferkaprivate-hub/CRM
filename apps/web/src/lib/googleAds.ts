import { MARKETING_ROUTES } from '@/seo/site';
import { isTelegram } from '@/lib/telegram';

/**
 * The Google Ads tag (gtag.js), for measuring what the adverts bring in.
 *
 * Production only, and public pages only — the owner's decision: the front and
 * schools pages, sign-in, registration and the advert form. It is never loaded
 * on test, and never inside the app, so Google does not see customers using
 * their own data. Nor in the Telegram Mini App, which opens on sign-in and is
 * customers at work, not visitors from an advert. The decision is made once,
 * on the page the visit starts on;
 * moving into the app afterwards sends nothing more (an Ads tag reports a page
 * view only when it is configured).
 *
 * Loaded from code rather than pasted into index.html, so this list of pages
 * and `MARKETING_ROUTES` cannot drift apart.
 */

const TAG_ID = 'AW-18542164649';
const PRODUCTION_HOST = 'eduway.uz';
const PUBLIC_PATHS = new Set([...MARKETING_ROUTES.map((route) => route.path), '/login', '/register', '/apply']);

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

export function startGoogleAds(): void {
  if (window.location.hostname !== PRODUCTION_HOST || isTelegram()) return;
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  if (!PUBLIC_PATHS.has(path)) return;

  window.dataLayer = window.dataLayer ?? [];
  window.gtag = function gtag() {
    // gtag.js reads the arguments object itself, exactly as Google's snippet pushes it.
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments);
  };
  window.gtag('js', new Date());
  window.gtag('config', TAG_ID);

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${TAG_ID}`;
  document.head.appendChild(script);
}
