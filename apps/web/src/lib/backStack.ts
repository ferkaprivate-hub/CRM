import { useEffect, useRef } from 'react';

/**
 * What "back" should close before it leaves the page: open dialogs, the
 * phone menu, a confirmation card. Each registers itself while open, newest
 * on top.
 *
 * Only the Telegram Mini App asks (`TelegramBridge`): its Back button, and the
 * phone's own back key inside Telegram, close the top one first, then go back
 * a page. A browser's back button is the browser's and is left alone.
 */

const stack: (() => void)[] = [];
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((fn) => fn());
}

/** Register something open; returns the call that unregisters it. */
export function pushBack(close: () => void): () => void {
  stack.push(close);
  emit();
  return () => {
    const index = stack.lastIndexOf(close);
    if (index >= 0) stack.splice(index, 1);
    emit();
  };
}

/** Close the newest thing open. False when nothing is. */
export function popBack(): boolean {
  const top = stack[stack.length - 1];
  if (!top) return false;
  top();
  return true;
}

export function backDepth(): number {
  return stack.length;
}

export function onBackChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/**
 * While `open`, "back" closes this first: Telegram's Back button and the
 * phone's back key in the Telegram Mini App.
 */
export function useCloseOnBack(open: boolean, close: () => void): void {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => (open ? pushBack(() => latest.current()) : undefined), [open]);
}
