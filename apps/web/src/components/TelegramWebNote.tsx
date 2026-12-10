import { ExternalLink } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { dictionaryFor } from '@/i18n/dictionaries';
import { currentLanguage } from '@/i18n/language';
import { telegramApp } from '@/lib/telegram';

/**
 * What Telegram Web (web.telegram.org) shows in place of the app.
 *
 * It opens a Mini App inside a frame of its own site, and the browser sends a
 * framed page none of its `SameSite=Lax` sign-in cookies, so signing in there
 * could never stick. Rather than weaken the cookies, the note offers the site
 * in a browser tab of its own (Boss's assumption of 2026-12-10). The Telegram
 * apps on phones and computers open the app whole and never see this.
 */
export function TelegramWebNote() {
  const t = dictionaryFor(currentLanguage()).telegram;
  const url = `${window.location.origin}/login`;

  const open = () => {
    const telegram = telegramApp();
    if (telegram) telegram.openLink(url);
    else window.open(url, '_blank', 'noopener');
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <BrandLogo className="mx-auto h-14 w-14" />
        <h1 className="mt-4 text-lg font-semibold text-slate-900">{t.webTitle}</h1>
        <p className="mt-2 text-sm text-slate-500">{t.webBody}</p>
        <button
          type="button"
          onClick={open}
          className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-sky-700"
        >
          <ExternalLink size={16} /> {t.openInBrowser}
        </button>
      </div>
    </div>
  );
}
