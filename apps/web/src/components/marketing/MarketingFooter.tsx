import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Mail, Send } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import type { LandingCopy } from '@/pages/Landing.copy';
import { NavLink, type MarketingNavItem } from './MarketingHeader';
import { SUPPORT_EMAIL, TELEGRAM_URL } from './links';

/** "Still have questions?" — the Telegram bot, and the mailbox once there is one. */
export function MarketingContact({ copy }: { copy: LandingCopy }) {
  return (
    <section id="contact" className="scroll-mt-20 border-t border-slate-100 py-20">
      <div className="mx-auto max-w-2xl px-4 text-center sm:px-6">
        <h2 className="text-3xl font-bold tracking-tight">{copy.contact.title}</h2>
        <p className="mt-3 text-base text-slate-600">{copy.contact.body}</p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <a
            href={TELEGRAM_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-sky-600/20 transition hover:bg-sky-700"
          >
            <Send size={17} />
            {copy.contact.telegram}
          </a>
          {SUPPORT_EMAIL && (
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-6 py-3.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <Mail size={17} />
              {copy.contact.email}
            </a>
          )}
        </div>
      </div>
    </section>
  );
}

export function MarketingFooter({ copy, productLinks }: { copy: LandingCopy; productLinks: MarketingNavItem[] }) {
  return (
    <footer className="border-t border-slate-200 bg-slate-50">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-4">
        <div className="md:col-span-2">
          <div className="flex items-center gap-2.5">
            <BrandLogo className="h-9 w-9" alt="" />
            <span className="text-lg font-bold tracking-tight">EduWay</span>
          </div>
          <p className="mt-3 max-w-sm text-sm text-slate-500">{copy.footer.tagline}</p>
        </div>

        <FooterColumn title={copy.footer.product}>
          {productLinks.map((item) => (
            <NavLink key={item.href} item={item} className="hover:text-slate-900" />
          ))}
        </FooterColumn>

        <FooterColumn title={copy.footer.account}>
          <Link to="/login" className="hover:text-slate-900">
            {copy.nav.signIn}
          </Link>
          <Link to="/register" className="hover:text-slate-900">
            {copy.nav.register}
          </Link>
          <a href={TELEGRAM_URL} target="_blank" rel="noreferrer" className="hover:text-slate-900">
            {copy.contact.telegram}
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
          © {new Date().getFullYear()} EduWay. {copy.footer.rights}
        </p>
      </div>
    </footer>
  );
}

function FooterColumn({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      <div className="mt-3 flex flex-col gap-2 text-sm text-slate-500">{children}</div>
    </div>
  );
}
