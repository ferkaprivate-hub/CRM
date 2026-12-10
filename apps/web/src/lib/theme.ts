import { useSyncExternalStore } from 'react';
import type { Theme } from '@edu/contracts';

/**
 * Light or dark, readable outside React.
 *
 * The theme is one class on `<html>`; every colour on screen follows from it
 * (see `tailwind.config.js`). A small store rather than a context provider, so
 * it can be applied before the first render — this module runs as soon as
 * `main.tsx` imports it — and read by any component without wrapping the tree.
 *
 * Light until somebody chooses otherwise. The choice is remembered in this
 * browser so a signed-out page (the landing page, sign-in, the advert form)
 * opens the way it was left, and on the account so it follows the person to
 * another device; when a session resolves, the account's choice wins.
 */

const STORAGE_KEY = 'theme';
const listeners = new Set<() => void>();

function readStored(): Theme {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

let current: Theme = readStored();

function paint(theme: Theme): void {
  document.documentElement.classList.toggle('dark', theme === 'dark');
  // The browser's own chrome (the address bar on phones) follows too.
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0f172a' : '#0284c7');
}

// Not when the marketing pages are rendered to HTML at build time: there is no
// document then, and the page's own inline script paints a stored dark theme.
if (typeof document !== 'undefined') paint(current);

export function currentTheme(): Theme {
  return current;
}

/** Show a theme and remember it in this browser. Saving it on the account is the caller's job. */
export function applyTheme(next: Theme): void {
  if (next === current) return;
  current = next;
  paint(next);
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Storage can be blocked; the theme still applies for this visit.
  }
  listeners.forEach((fn) => fn());
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Hear the theme change outside React (the Telegram Mini App's own chrome follows it). */
export function onThemeChange(fn: (theme: Theme) => void): () => void {
  return subscribe(() => fn(current));
}

/** The theme on screen, re-rendering when it changes. */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, currentTheme, currentTheme);
}
