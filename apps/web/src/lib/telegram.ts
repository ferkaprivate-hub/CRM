import { useSyncExternalStore } from 'react';
import type { Theme } from '@edu/contracts';
import { currentTheme, onThemeChange } from './theme';

/**
 * The website as a Telegram Mini App (the owner's decisions of 2026-12-10).
 *
 * A bot's menu button opens the site inside Telegram; it is the same website,
 * signed in with a phone and password as anywhere else. Nothing here runs for
 * an ordinary visitor: a visit counts as Telegram's only when Telegram's
 * launch parameters (`#tgWebAppVersion=…`) are in the address it opened, and
 * only then is Telegram's script fetched (`startTelegram`, before the first
 * render). The visit remembers it for this tab, because the first navigation
 * drops the address's `#…` part.
 *
 * Telegram Web (web.telegram.org) shows a Mini App inside a frame of its own
 * site, where the browser sends none of our `SameSite=Lax` sign-in cookies.
 * There the app does not start at all; `TelegramWebNote` offers to open the
 * site in the browser instead.
 */

const SCRIPT_URL = 'https://telegram.org/js/telegram-web-app.js';
/** How long the first render waits for Telegram's script before going on without it. */
const SCRIPT_WAIT_MS = 4000;
const FLAG = 'eduway.telegram';
const LAUNCH_PARAMS = /[#&]tgWebApp(?:Data|Version|Platform)=/;

/** The part of `window.Telegram.WebApp` this app uses. */
export interface TelegramWebApp {
  version: string;
  platform: string;
  ready(): void;
  expand(): void;
  isVersionAtLeast(version: string): boolean;
  setHeaderColor(color: string): void;
  setBackgroundColor(color: string): void;
  setBottomBarColor?(color: string): void;
  disableVerticalSwipes?(): void;
  openLink(url: string): void;
  openTelegramLink(url: string): void;
  /** Bot API 8.0. */
  downloadFile?(params: { url: string; file_name: string }, callback?: (accepted: boolean) => void): void;
  BackButton: {
    show(): void;
    hide(): void;
    onClick(callback: () => void): void;
    offClick(callback: () => void): void;
  };
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

/** The colours of Telegram's bar and background, so they meet the app's own (see tailwind.config.js). */
const CHROME: Record<Theme, { header: string; background: string }> = {
  light: { header: '#ffffff', background: '#f8fafc' },
  dark: { header: '#0f172a', background: '#020617' },
};

let launched = false;
let framed = false;
let app: TelegramWebApp | null = null;
const listeners = new Set<() => void>();

function readFlag(): boolean {
  try {
    return sessionStorage.getItem(FLAG) === '1';
  } catch {
    return false;
  }
}

/**
 * Keep the launch parameters where Telegram's script looks for them once the
 * address has lost them (`__telegram__initParams`, as the script itself
 * stores them), in case the script arrives after the first navigation.
 */
function keepLaunchParams(hash: string): void {
  try {
    if (sessionStorage.getItem('__telegram__initParams')) return;
    const params = Object.fromEntries(new URLSearchParams(hash.replace(/^#/, '')));
    sessionStorage.setItem('__telegram__initParams', JSON.stringify(params));
  } catch {
    // Storage can be blocked; the script reads the address itself when it can.
  }
}

/** Telegram's script, or null if it does not come. A page that already has it (a test) uses that. */
function loadScript(): Promise<TelegramWebApp | null> {
  if (window.Telegram?.WebApp) return Promise.resolve(window.Telegram.WebApp);
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve(window.Telegram?.WebApp ?? null);
    script.onerror = () => resolve(null);
    document.head.appendChild(script);
  });
}

function paintChrome(webApp: TelegramWebApp, theme: Theme): void {
  if (!webApp.isVersionAtLeast('6.1')) return;
  webApp.setHeaderColor(CHROME[theme].header);
  webApp.setBackgroundColor(CHROME[theme].background);
  if (webApp.isVersionAtLeast('7.10')) webApp.setBottomBarColor?.(CHROME[theme].background);
}

function begin(webApp: TelegramWebApp): void {
  app = webApp;
  webApp.ready();
  if (!framed) {
    webApp.expand();
    // A list scrolled back to its top must not pull the whole app shut.
    if (webApp.isVersionAtLeast('7.7')) webApp.disableVerticalSwipes?.();
    paintChrome(webApp, currentTheme());
    onThemeChange((theme) => paintChrome(webApp, theme));
    document.addEventListener('click', openOutside);
  }
  listeners.forEach((fn) => fn());
}

/**
 * Called once from `main.tsx`. Resolves at once for an ordinary visit; from
 * Telegram, once its script is there (or after a few seconds without it, so a
 * slow telegram.org never keeps the app from opening).
 */
export function startTelegram(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  const hash = window.location.hash;
  launched = LAUNCH_PARAMS.test(hash) || readFlag();
  if (!launched) return Promise.resolve();

  try {
    sessionStorage.setItem(FLAG, '1');
  } catch {
    // Without storage a reload inside Telegram is an ordinary visit; the app still works.
  }
  if (LAUNCH_PARAMS.test(hash)) keepLaunchParams(hash);
  try {
    framed = window.self !== window.top;
  } catch {
    framed = true;
  }
  document.documentElement.classList.add('tg');

  const loaded = loadScript().then((webApp) => {
    if (webApp) begin(webApp);
  });
  return Promise.race([loaded, new Promise<void>((resolve) => window.setTimeout(resolve, SCRIPT_WAIT_MS))]);
}

/** This visit was opened from Telegram's Mini App button. */
export function isTelegram(): boolean {
  return launched;
}

/** Opened in Telegram Web's frame, where signing in cannot work. */
export function isTelegramWebFrame(): boolean {
  return launched && framed;
}

/** Telegram's Mini App interface, once its script is there; null on an ordinary visit. */
export function telegramApp(): TelegramWebApp | null {
  return app;
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** `telegramApp()`, re-rendering when the script arrives late. */
export function useTelegramApp(): TelegramWebApp | null {
  return useSyncExternalStore(subscribe, telegramApp, () => null);
}

/**
 * A link out of the app opens outside it: a t.me link inside Telegram, any
 * other in the phone's browser, which a webview cannot open a tab of its own
 * for. Links within the site are left to the router.
 */
function openOutside(event: MouseEvent): void {
  if (event.defaultPrevented || event.button !== 0 || !app) return;
  const anchor = (event.target as Element | null)?.closest?.('a[href]');
  if (!(anchor instanceof HTMLAnchorElement)) return;
  let url: URL;
  try {
    url = new URL(anchor.href, window.location.href);
  } catch {
    return;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (url.origin === window.location.origin) {
    // A page of the site meant for a new tab: a webview has none, so here.
    if (anchor.target === '_blank') {
      event.preventDefault();
      window.location.assign(url.href);
    }
    return;
  }
  event.preventDefault();
  if (/^(t|telegram)\.me$/i.test(url.hostname)) app.openTelegramLink(url.href);
  else app.openLink(url.href);
}
