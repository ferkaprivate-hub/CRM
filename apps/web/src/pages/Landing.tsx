import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  Check,
  Layers,
  Receipt,
  School,
  ShieldCheck,
  Sparkles,
  UserCog,
  Users,
  Wallet,
} from 'lucide-react';
import type { Language } from '@edu/contracts';
import { MarketingHeader, type MarketingNavItem } from '@/components/marketing/MarketingHeader';
import { MarketingContact, MarketingFooter } from '@/components/marketing/MarketingFooter';
import { useMarketingPage } from '@/components/marketing/useMarketingPage';
import { marketingPath } from '@/seo/site';
import { COPY } from './Landing.copy';

const FEATURE_ICONS = [Users, Layers, Wallet, AlertCircle, Receipt, UserCog, BarChart3, ShieldCheck];

/**
 * The public front page: `/` in Uzbek, `/ru` and `/en` (`@/seo/site`).
 *
 * Deliberately outside every route guard: a signed-in visitor still sees it,
 * with the sign-in pair replaced by one button into the app. Bouncing them to
 * the dashboard would make the marketing page unreachable to our own customers.
 *
 * It is also rendered to HTML at build time (`src/prerender.tsx`) so search
 * engines and AI crawlers read the real text; nothing here may touch `window`
 * or `document` outside an effect.
 */
export function Landing({ lang }: { lang: Language }) {
  const { chooseLanguage } = useMarketingPage('home', lang);
  const t = COPY[lang];
  const schoolsHref = marketingPath('schools', lang);
  const navLinks: MarketingNavItem[] = [
    { href: '#features', label: t.nav.features },
    { href: schoolsHref, label: t.nav.schools, page: true },
    { href: '#how', label: t.nav.how },
    { href: '#contact', label: t.nav.contact },
  ];

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <MarketingHeader copy={t} page="home" lang={lang} onLanguage={chooseLanguage} links={navLinks} />

      {/* ---------- hero ---------- */}
      <section id="top" className="relative overflow-hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 -top-40 h-[32rem] bg-gradient-to-br from-sky-100 via-sky-50 to-transparent blur-3xl"
        />
        <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:py-24">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
              <Sparkles size={13} />
              {t.hero.badge}
            </span>
            <h1 className="mt-5 text-4xl font-bold leading-[1.12] tracking-tight sm:text-5xl">
              {t.hero.title} <span className="text-sky-600">{t.hero.accent}</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600">
              {t.hero.subtitle}
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link
                to="/register"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-sky-600/20 transition hover:bg-sky-700"
              >
                {t.hero.primary}
                <ArrowRight size={18} />
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-6 py-3.5 text-sm font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
              >
                {t.hero.secondary}
              </Link>
            </div>
            <p className="mt-4 flex items-center gap-1.5 text-xs text-slate-400">
              <Check size={13} />
              {t.hero.note}
            </p>
          </div>

          <AppPreview copy={t.preview} />
        </div>
      </section>

      {/* ---------- features ---------- */}
      <section id="features" className="scroll-mt-20 border-t border-slate-100 bg-slate-50/60 py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">{t.features.title}</h2>
            <p className="mt-3 text-base text-slate-600">{t.features.subtitle}</p>
          </div>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {t.features.items.map((item, i) => {
              const Icon = FEATURE_ICONS[i] ?? Users;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl border border-slate-200 bg-white p-6 transition hover:border-sky-200 hover:shadow-sm"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
                    <Icon size={21} />
                  </span>
                  <h3 className="mt-4 font-semibold text-slate-900">{item.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{item.body}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ---------- private schools ---------- */}
      <section className="px-4 pt-16 sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 rounded-3xl border border-emerald-200 bg-emerald-50 p-7 sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div className="flex items-start gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white text-emerald-600 ring-1 ring-emerald-200">
              <School size={24} />
            </span>
            <div>
              <h2 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">{t.schoolsTeaser.title}</h2>
              <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-600">{t.schoolsTeaser.body}</p>
            </div>
          </div>
          <Link
            to={schoolsHref}
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700"
          >
            {t.schoolsTeaser.link}
            <ArrowRight size={17} />
          </Link>
        </div>
      </section>

      {/* ---------- how it works ---------- */}
      <section id="how" className="scroll-mt-20 py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">{t.how.title}</h2>
            <p className="mt-3 text-base text-slate-600">{t.how.subtitle}</p>
          </div>
          <ol className="mt-12 grid gap-6 md:grid-cols-3">
            {t.how.steps.map((step, i) => (
              <li key={step.title} className="relative rounded-2xl border border-slate-200 p-7">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-sky-600 text-sm font-bold text-white">
                  {i + 1}
                </span>
                <h3 className="mt-4 text-lg font-semibold text-slate-900">{step.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ---------- closing call to action ---------- */}
      <section className="px-4 pb-20 sm:px-6">
        <div className="mx-auto max-w-6xl rounded-3xl bg-gradient-to-br from-sky-600 to-sky-700 px-6 py-14 text-center shadow-xl shadow-sky-600/20">
          <h2 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
            {t.cta.title}
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-sky-50">{t.cta.body}</p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Link
              to="/register"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-6 py-3.5 text-sm font-semibold text-sky-700 transition hover:bg-sky-50"
            >
              {t.cta.button}
              <ArrowRight size={18} />
            </Link>
            <Link
              to="/login"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/40 px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-white/10"
            >
              {t.cta.secondary}
            </Link>
          </div>
        </div>
      </section>

      <MarketingContact copy={t} />
      <MarketingFooter
        copy={t}
        productLinks={[
          { href: '#features', label: t.nav.features },
          { href: '#how', label: t.nav.how },
          { href: schoolsHref, label: t.nav.schools, page: true },
        ]}
      />
    </div>
  );
}

/**
 * A stylised picture of the dashboard, drawn in markup rather than shipped as a
 * screenshot: it stays sharp on any display, translates with the switcher, and
 * never goes stale when the real dashboard is restyled.
 */
function AppPreview({ copy }: { copy: (typeof COPY)['en']['preview'] }) {
  const stats = [
    { label: copy.students, value: '248', tone: 'text-slate-900' },
    { label: copy.groups, value: '18', tone: 'text-slate-900' },
    { label: copy.collected, value: '32.4M', tone: 'text-emerald-600' },
    { label: copy.debtors, value: '7', tone: 'text-rose-600' },
  ];

  return (
    <div className="relative">
      <div
        aria-hidden
        className="absolute -inset-4 rounded-[2rem] bg-gradient-to-tr from-sky-200/50 to-transparent blur-2xl"
      />
      <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/10">
        <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-4 py-3">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-300" />
          <span className="h-2.5 w-2.5 rounded-full bg-amber-300" />
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-300" />
          <span className="ml-2 text-xs font-medium text-slate-400">{copy.title}</span>
        </div>

        <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4">
          {stats.map((stat) => (
            <div key={stat.label} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
              <p className="truncate text-[11px] font-medium text-slate-400">{stat.label}</p>
              <p className={`mt-1 text-xl font-bold ${stat.tone}`}>{stat.value}</p>
            </div>
          ))}
        </div>

        <div className="px-4 pb-5">
          <p className="mb-2 text-xs font-semibold text-slate-500">{copy.listTitle}</p>
          <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-100">
            {copy.rows.map((row) => (
              <div key={row.name} className="flex items-center justify-between gap-3 px-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-800">{row.name}</p>
                  <p className="truncate text-xs text-slate-400">{row.group}</p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ring-1 ring-inset ${
                    row.paid
                      ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/20'
                      : 'bg-amber-50 text-amber-700 ring-amber-600/20'
                  }`}
                >
                  {row.paid ? copy.paid : copy.pending}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
