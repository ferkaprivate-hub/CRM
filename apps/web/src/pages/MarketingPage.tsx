import type { MarketingRoute } from '@/seo/site';
import { Landing } from './Landing';
import { PrivateSchools } from './PrivateSchools';

/** The public page for one address of `MARKETING_ROUTES` — the router and the prerender both draw it. */
export function MarketingPage({ route }: { route: MarketingRoute }) {
  return route.page === 'schools' ? <PrivateSchools lang={route.lang} /> : <Landing lang={route.lang} />;
}
