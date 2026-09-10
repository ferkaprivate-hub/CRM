import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  Check,
  GraduationCap,
  Layers,
  Mail,
  Menu,
  Receipt,
  Send,
  ShieldCheck,
  Sparkles,
  UserCog,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { usePageVisit } from '@/hooks/usePageVisit';
import { COPY, LANGS, type Lang } from './Landing.copy';

/** Support bot. The org-side Telegram integration is separate and untouched. */
const TELEGRAM_URL = 'https://t.me/EduWaysupportbot';

/**
 * Support mailbox. Empty on purpose until we have one — the email button and
 * its footer link stay hidden while this is blank, so the page never shows a
 * dead address.
 */
const SUPPORT_EMAIL = '';

const LANG_STORAGE_KEY = 'landingLang';

function detectLang(): Lang {
  const stored = localStorage.getItem(LANG_STORAGE_KEY);
  if (stored === 'uz' || stored === 'ru' || stored === 'en') return stored;
  const browser = navigator.language.toLowerCase();
  if (browser.startsWith('ru')) return 'ru';
  if (browser.startsWith('uz')) return 'uz';
  return 'en';
}

const FEATURE_ICONS = [Users, Layers, Wallet, AlertCircle, Receipt, UserCog, BarChart3, ShieldCheck];

/**
 * The public front page at `/`.
 *
 * Deliberately outside every route guard: a signed-in visitor still sees it,
 * with the sign-in pair replaced by one button into the app. Bouncing them to
 * the dashboard would make the marketing page unreachable to our own customers.
 */
export function Landing() {
  usePageVisit('/');
  const { user, isPlatformAdmin } = useAuth();
  const [lang, setLang] = useState<Lang>(detectLang);
  const [menuOpen, setMenuOpen] = useState(false);
  const t = COPY[lang];

  const chooseLang = (next: Lang) => {
    setLang(next);
    localStorage.setItem(LANG_STORAGE_KEY, next);
  };

  // Title, description and `lang` follow the switcher, so a shared link reads
  // correctly in whichever language the visitor picked.
  useEffect(() => {
    const previousTitle = document.title;
    const previousLang = document.documentElement.lang;
    document.title = t.metaTitle;
    document.documentElement.lang = lang;
    document.documentElement.classList.add('scroll-smooth');

    const meta =
      document.querySelector<HTMLMetaElement>('meta[name="description"]') ??
      document.head.appendChild(
        Object.assign(document.createElement('meta'), { name: 'description' }),
      );
    meta.content = t.metaDescription;

    return () => {
      document.title = previousTitle;
      document.documentElement.lang = previousLang;
      document.documentElement.classList.remove('scroll-smooth');
    };
  }, [lang, t]);

  const appHref = isPlatformAdmin ? '/admin' : '/dashboard';
  const navLinks = [
    { href: '#features', label: t.nav.features },
    { href: '#how', label: t.nav.how },
    { href: '#contact', label: t.nav.contact },
  ];

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* ---------- header ---------- */}
      <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <a href="#top" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-600 text-white shadow-sm shadow-sky-600/25">
              <GraduationCap size={20} />
            </span>
            <span className="text-lg font-bold tracking-tight">EduWay</span>
          </a>

          <nav className="hidden items-center gap-7 md:flex">
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="text-sm font-medium text-slate-600 transition hover:text-slate-900"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            <LangSwitcher lang={lang} onChange={chooseLang} />
            {user ? (
              <Link
                to={appHref}
                className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-sky-700"
              >
                {t.nav.dashboard}
                <ArrowRight size={16} />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="hidden rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 sm:inline-flex"
                >
                  {t.nav.signIn}
                </Link>
                <Link
                  to="/register"
                  className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-sky-700"
                >
                  {t.nav.register}
                </Link>
              </>
            )}
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-label={t.nav.menu}
              className="rounded-lg p-2 text-slate-600 transition hover:bg-slate-100 md:hidden"
            >
              {menuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-3 md:hidden">
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setMenuOpen(false)}
                className="block rounded-lg px-3 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                {link.label}
              </a>
            ))}
            {!user && (
              <Link
                to="/login"
                className="block rounded-lg px-3 py-2.5 text-sm font-medium text-sky-600 hover:bg-sky-50 sm:hidden"
              >
                {t.nav.signIn}
              </Link>
            )}
          </div>
        )}
      </header>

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

      {/* ---------- contact ---------- */}
      <section id="contact" className="scroll-mt-20 border-t border-slate-100 py-20">
        <div className="mx-auto max-w-2xl px-4 text-center sm:px-6">
          <h2 className="text-3xl font-bold tracking-tight">{t.contact.title}</h2>
          <p className="mt-3 text-base text-slate-600">{t.contact.body}</p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <a
              href={TELEGRAM_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-sky-600/20 transition hover:bg-sky-700"
            >
              <Send size={17} />
              {t.contact.telegram}
            </a>
            {SUPPORT_EMAIL && (
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-6 py-3.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <Mail size={17} />
                {t.contact.email}
              </a>
            )}
          </div>
        </div>
      </section>

      {/* ---------- footer ---------- */}
      <footer className="border-t border-slate-200 bg-slate-50">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-4">
          <div className="md:col-span-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-600 text-white">
                <GraduationCap size={20} />
              </span>
              <span className="text-lg font-bold tracking-tight">EduWay</span>
            </div>
            <p className="mt-3 max-w-sm text-sm text-slate-500">{t.footer.tagline}</p>
          </div>

          <FooterColumn title={t.footer.product}>
            <a href="#features" className="hover:text-slate-900">
              {t.nav.features}
            </a>
            <a href="#how" className="hover:text-slate-900">
              {t.nav.how}
            </a>
          </FooterColumn>

          <FooterColumn title={t.footer.account}>
            <Link to="/login" className="hover:text-slate-900">
              {t.nav.signIn}
            </Link>
            <Link to="/register" className="hover:text-slate-900">
              {t.nav.register}
            </Link>
            <a href={TELEGRAM_URL} target="_blank" rel="noreferrer" className="hover:text-slate-900">
              {t.contact.telegram}
            </a>
            {SUPPORT_EMAIL && (
              <a href={`mailto:${SUPPORT_EMAIL}`} className="hover:text-slate-900">
                {SUPPORT_EMAIL}
              </a>
            )}
          </FooterColumn>
        </div>
        <div className="border-t border-slate-200 py-6">
          <p className="text-center text-xs text-slate-400">
            © {new Date().getFullYear()} EduWay. {t.footer.rights}
          </p>
        </div>
      </footer>
    </div>
  );
}

function FooterColumn({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      <div className="mt-3 flex flex-col gap-2 text-sm text-slate-500">{children}</div>
    </div>
  );
}

function LangSwitcher({ lang, onChange }: { lang: Lang; onChange: (next: Lang) => void }) {
  return (
    <div className="flex rounded-lg bg-slate-100 p-0.5">
      {LANGS.map((option) => (
        <button
          key={option.code}
          type="button"
          onClick={() => onChange(option.code)}
          title={option.label}
          aria-pressed={lang === option.code}
          className={`rounded-md px-2 py-1 text-xs font-semibold transition ${
            lang === option.code
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-500 hover:text-slate-700'
          }`}
        >
          {option.short}
        </button>
      ))}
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
