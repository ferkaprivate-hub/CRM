import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CalendarDays,
  Check,
  ClipboardList,
  FileText,
  GraduationCap,
  School,
  UserCheck,
  Users,
} from 'lucide-react';
import type { Language } from '@edu/contracts';
import { MarketingHeader, type MarketingNavItem } from '@/components/marketing/MarketingHeader';
import { MarketingContact, MarketingFooter } from '@/components/marketing/MarketingFooter';
import { useMarketingPage } from '@/components/marketing/useMarketingPage';
import { marketingPath } from '@/seo/site';
import { COPY } from './Landing.copy';
import { SCHOOLS_COPY, type SchoolsCopy } from './PrivateSchools.copy';

const ACADEMIC_ICONS = [BookOpen, CalendarDays, ClipboardList, Users, GraduationCap, FileText, BarChart3, UserCheck];

/**
 * The page for private schools: `/xususiy-maktablar`, `/ru/chastnye-shkoly`,
 * `/en/private-schools` (`@/seo/site`). What a school gets on top of the
 * course-centre screens — the journal, the timetable, grades and the Tabel —
 * for the searches a school director actually makes.
 *
 * Rendered to HTML at build time like the front page, so nothing here may
 * touch `window` or `document` outside an effect.
 */
export function PrivateSchools({ lang }: { lang: Language }) {
  const { chooseLanguage } = useMarketingPage('schools', lang);
  const t = COPY[lang];
  const s = SCHOOLS_COPY[lang];
  const homeHref = marketingPath('home', lang);
  const navLinks: MarketingNavItem[] = [
    { href: '#features', label: t.nav.features },
    { href: homeHref, label: t.nav.centres, page: true },
    { href: '#how', label: t.nav.how },
    { href: '#contact', label: t.nav.contact },
  ];

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <MarketingHeader copy={t} page="schools" lang={lang} onLanguage={chooseLanguage} links={navLinks} />

      {/* ---------- hero ---------- */}
      <section id="top" className="relative overflow-hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 -top-40 h-[32rem] bg-gradient-to-br from-emerald-100 via-sky-50 to-transparent blur-3xl"
        />
        <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:py-24">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
              <School size={13} />
              {s.hero.badge}
            </span>
            <h1 className="mt-5 text-4xl font-bold leading-[1.12] tracking-tight sm:text-5xl">
              {s.hero.title} <span className="text-sky-600">{s.hero.accent}</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600">{s.hero.subtitle}</p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link
                to="/register"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-sky-600/20 transition hover:bg-sky-700"
              >
                {s.hero.primary}
                <ArrowRight size={18} />
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-6 py-3.5 text-sm font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
              >
                {s.hero.secondary}
              </Link>
            </div>
            <p className="mt-4 flex items-center gap-1.5 text-xs text-slate-400">
              <Check size={13} />
              {s.hero.note}
            </p>
          </div>

          <JournalPreview copy={s.preview} />
        </div>
      </section>

      {/* ---------- academic features ---------- */}
      <section id="features" className="scroll-mt-20 border-t border-slate-100 bg-slate-50/60 py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">{s.academic.title}</h2>
            <p className="mt-3 text-base text-slate-600">{s.academic.subtitle}</p>
          </div>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {s.academic.items.map((item, i) => {
              const Icon = ACADEMIC_ICONS[i] ?? BookOpen;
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

      {/* ---------- the school office ---------- */}
      <section className="py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">{s.office.title}</h2>
            <p className="mt-3 text-base text-slate-600">{s.office.subtitle}</p>
          </div>
          <ul className="mx-auto mt-10 grid max-w-4xl gap-3 sm:grid-cols-2">
            {s.office.items.map((item) => (
              <li key={item} className="flex items-start gap-3 rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-700">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                  <Check size={13} />
                </span>
                {item}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ---------- how it works ---------- */}
      <section id="how" className="scroll-mt-20 border-t border-slate-100 py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">{s.how.title}</h2>
            <p className="mt-3 text-base text-slate-600">{s.how.subtitle}</p>
          </div>
          <ol className="mt-12 grid gap-6 md:grid-cols-3">
            {s.how.steps.map((step, i) => (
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
          <h2 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">{s.cta.title}</h2>
          <p className="mx-auto mt-3 max-w-xl text-sky-50">{s.cta.body}</p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Link
              to="/register"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-6 py-3.5 text-sm font-semibold text-sky-700 transition hover:bg-sky-50"
            >
              {s.cta.button}
              <ArrowRight size={18} />
            </Link>
            <Link
              to="/login"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/40 px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-white/10"
            >
              {s.cta.secondary}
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
          { href: homeHref, label: t.nav.centres, page: true },
        ]}
      />
    </div>
  );
}

/** A stylised journal page, drawn in markup like the front page's dashboard. */
function JournalPreview({ copy }: { copy: SchoolsCopy['preview'] }) {
  return (
    <div className="relative">
      <div aria-hidden className="absolute -inset-4 rounded-[2rem] bg-gradient-to-tr from-emerald-200/50 to-transparent blur-2xl" />
      <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/10">
        <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-4 py-3">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-300" />
          <span className="h-2.5 w-2.5 rounded-full bg-amber-300" />
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-300" />
          <span className="ml-2 text-xs font-medium text-slate-400">{copy.title}</span>
        </div>
        <div className="px-4 py-4">
          <p className="mb-3 text-sm font-semibold text-slate-700">{copy.lesson}</p>
          <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-100">
            {copy.rows.map((row) => (
              <div key={row.name} className="flex items-center justify-between gap-3 px-3 py-2.5">
                <p className="min-w-0 truncate text-sm font-medium text-slate-800">{row.name}</p>
                <div className="flex shrink-0 items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ring-1 ring-inset ${
                      row.mark === null
                        ? 'bg-rose-50 text-rose-700 ring-rose-600/20'
                        : 'bg-emerald-50 text-emerald-700 ring-emerald-600/20'
                    }`}
                  >
                    {row.mark === null ? copy.absent : copy.present}
                  </span>
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-lg text-sm font-bold ${
                      row.mark === null ? 'bg-slate-50 text-slate-300' : 'bg-sky-50 text-sky-700'
                    }`}
                  >
                    {row.mark ?? '—'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
