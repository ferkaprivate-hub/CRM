import { useI18n } from '@/i18n';
import { notify } from '@/lib/feedback';
import { telegramApp } from '@/lib/telegram';

/**
 * The print buttons' action. In a browser it is `window.print()`. Telegram's
 * webview has no printing, and `window.print()` there does nothing at all, so
 * in the Mini App the same page opens in the phone's browser (`openLink`),
 * which can print or save a PDF, and a note says so: the browser has no
 * session of its own, so it may ask the person to sign in first, and sign-in
 * brings them back to this page.
 */
export function usePrint(): () => void {
  const { t } = useI18n();
  return () => {
    const app = telegramApp();
    if (!app) {
      window.print();
      return;
    }
    notify.info(t.common.printInBrowser);
    app.openLink(window.location.href);
  };
}
