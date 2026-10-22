import { lazy, type ComponentType } from 'react';

const RELOADED_AT = 'chunk-reload-at';

/**
 * A screen fetched the first time it is opened, so the public pages do not
 * download the whole app before showing anything.
 *
 * A tab left open across a deploy still runs the old bundle, and asks for chunk
 * files the new image no longer has. That failure is answered with one reload,
 * which picks up the new version; the timestamp guard stops a genuinely broken
 * chunk from reloading forever, and lets the error through instead.
 */
export function lazyPage<P extends object>(load: () => Promise<ComponentType<P>>) {
  return lazy(async () => {
    try {
      return { default: await load() };
    } catch (error) {
      if (reloadOnce()) return new Promise<never>(() => {});
      throw error;
    }
  });
}

function reloadOnce(): boolean {
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED_AT) ?? 0) < 60_000) return false;
    sessionStorage.setItem(RELOADED_AT, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}
