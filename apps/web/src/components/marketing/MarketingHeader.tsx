import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, ChevronDown, Globe, Menu, X } from 'lucide-react';
import type { Language } from '@edu/contracts';
import { useAuth } from '@/lib/auth';
import { LANGUAGE_OPTIONS } from '@/i18n/language';
import { ThemeToggle } from '@/components/ThemeToggle';
import { BrandLogo } from '@/components/BrandLogo';
import type { LandingCopy } from '@/pages/Landing.copy';
import { marketingPath, type MarketingPageId } from '@/seo/site';

export interface MarketingNavItem {
  label: string;
  href: string;
  /** Another page (a router link) rather than a section of this one (an anchor). */
  page?: boolean;
}

/** One navigation entry: a router link to another page, or an anchor on this one. */
export function NavLink({ item, className, onClick }: { item: MarketingNavItem; className: string; onClick?: () => void }) {
  return item.page ? (
    <Link to={item.href} className={className} onClick={onClick}>
      {item.label}
    </Link>
  ) : (
    <a href={item.href} className={className} onClick={onClick}>
      {item.label}
    </a>
  );
}

/**
 * The header of the public pages. A signed-in visitor gets one button into the
 * app instead of the sign-in pair. The language buttons are real links to that
 * language's address of the same page, so a crawler finds every translation by
 * following them; `onLanguage` remembers the choice on the way.
 */
export function MarketingHeader({
  copy,
  page,
  lang,
  onLanguage,
  links,
}: {
  copy: LandingCopy;
  page: MarketingPageId;
  lang: Language;
  onLanguage: (next: Language) => void;
  links: MarketingNavItem[];
}) {
  const { user, isPlatformAdmin } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const appHref = isPlatformAdmin ? '/admin' : '/dashboard';

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/85 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link to={marketingPath('home', lang)} className="flex items-center gap-2.5">
          <BrandLogo className="h-9 w-9" alt="" />
          <span className="text-lg font-bold tracking-tight">EduWay</span>
        </Link>

        <nav className="hidden items-center gap-7 md:flex">
          {links.map((item) => (
            <NavLink key={item.href} item={item} className="text-sm font-medium text-slate-600 transition hover:text-slate-900" />
          ))}
        </nav>

        <div className="flex items-center gap-2 sm:gap-3">
          <LangSwitcher page={page} lang={lang} onChange={onLanguage} />
          <LangMenu page={page} lang={lang} onChange={onLanguage} label={copy.nav.language} />
          <ThemeToggle />
          {user ? (
            <Link
              to={appHref}
              className="hidden items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-sky-700 sm:inline-flex"
            >
              {copy.nav.dashboard}
              <ArrowRight size={16} />
            </Link>
          ) : (
            <>
              <Link
                to="/login"
                className="hidden rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 sm:inline-flex"
              >
                {copy.nav.signIn}
              </Link>
              <Link
                to="/register"
                className="hidden items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-sky-700 sm:inline-flex"
              >
                {copy.nav.register}
              </Link>
            </>
          )}
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-label={copy.nav.menu}
            className="rounded-lg p-2 text-slate-600 transition hover:bg-slate-100 md:hidden"
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-3 md:hidden">
          {links.map((item) => (
            <NavLink
              key={item.href}
              item={item}
              onClick={() => setMenuOpen(false)}
              className="block rounded-lg px-3 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
            />
          ))}
          {/* On phones the account buttons live here, not in the crowded bar. */}
          {user ? (
            <Link
              to={appHref}
              className="block rounded-lg px-3 py-2.5 text-sm font-medium text-sky-600 hover:bg-sky-50 sm:hidden"
            >
              {copy.nav.dashboard}
            </Link>
          ) : (
            <>
              <Link
                to="/login"
                className="block rounded-lg px-3 py-2.5 text-sm font-medium text-sky-600 hover:bg-sky-50 sm:hidden"
              >
                {copy.nav.signIn}
              </Link>
              <Link
                to="/register"
                className="block rounded-lg px-3 py-2.5 text-sm font-medium text-sky-600 hover:bg-sky-50 sm:hidden"
              >
                {copy.nav.register}
              </Link>
            </>
          )}
        </div>
      )}
    </header>
  );
}

function LangSwitcher({
  page,
  lang,
  onChange,
}: {
  page: MarketingPageId;
  lang: Language;
  onChange: (next: Language) => void;
}) {
  return (
    // From md up only; phones get LangMenu. Still in the HTML on phones, so a
    // crawler finds every translation whatever width it renders at.
    <div className="hidden rounded-lg bg-slate-100 p-0.5 md:flex">
      {LANGUAGE_OPTIONS.map((option) => (
        <Link
          key={option.code}
          to={marketingPath(page, option.code)}
          hrefLang={option.code}
          onClick={() => onChange(option.code)}
          title={option.label}
          aria-current={lang === option.code ? 'page' : undefined}
          className={`rounded-md px-2 py-1 text-xs font-semibold transition ${
            lang === option.code ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
          }`}
        >
          {option.short}
        </Link>
      ))}
    </div>
  );
}

/**
 * Phones: the same three links as a dropdown, as in the app's own header — the
 * segmented buttons crowded the logo on a narrow screen. Each option is still a
 * link to that language's address, so choosing one is the same as on desktop.
 */
function LangMenu({
  page,
  lang,
  onChange,
  label,
}: {
  page: MarketingPageId;
  lang: Language;
  onChange: (next: Language) => void;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    // pointerdown covers a tap as well as a click.
    const outside = (e: Event) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  const current = LANGUAGE_OPTIONS.find((o) => o.code === lang) ?? LANGUAGE_OPTIONS[0];

  return (
    <div ref={ref} className="relative md:hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
      >
        <Globe size={16} />
        <span>{current.short}</span>
        <ChevronDown size={14} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-1 w-44 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-xl"
        >
          {LANGUAGE_OPTIONS.map((option) => (
            <Link
              key={option.code}
              role="menuitem"
              to={marketingPath(page, option.code)}
              hrefLang={option.code}
              aria-current={option.code === lang ? 'page' : undefined}
              onClick={() => {
                onChange(option.code);
                setOpen(false);
              }}
              className="flex w-full items-center justify-between px-3 py-2.5 text-sm text-slate-700 transition hover:bg-slate-50"
            >
              <span>{option.label}</span>
              {option.code === lang && <Check size={14} className="text-sky-600" />}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
