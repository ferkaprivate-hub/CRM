/**
 * Popup messages and confirmations, for the whole app (the owner's decision:
 * no browser `alert`, `confirm` or `prompt` anywhere).
 *
 * A tiny store rather than React state, so anything can call it — a click
 * handler, or the API client announcing that a save went through — and
 * `FeedbackHost`, mounted once at the root, draws what is in it:
 *
 *  - `notify.done('saved')` and friends: a short success popup, top right.
 *    The API client calls it after each save, add and delete (`announce` in
 *    `api/http.ts`), so screens do not have to. A success that lands while the
 *    last one is still showing replaces it, so a step that makes three calls
 *    shows one popup, not a stack.
 *  - `notify.error(text)`: what used to be an `alert`. Errors stack and stay
 *    a little longer. An error in a form being filled in stays in the form.
 *  - `ask({ message, action })`: the confirmation card, resolving to whether
 *    the person agreed. Deleting, removing and disabling get a red button.
 *  - `showCopy({ title, text })`: the text to copy by hand when the browser
 *    refuses the clipboard.
 */

/** A success the interface words itself, in the reader's language. */
export type DoneKey = 'saved' | 'added' | 'deleted' | 'paid' | 'passwordReset' | 'approved' | 'rejected' | 'moved';

export type ToastKind = 'success' | 'error' | 'info';

export interface Toast {
  id: number;
  kind: ToastKind;
  /** Words chosen by the interface, translated when drawn. */
  key?: DoneKey;
  /** Words that arrived already written: the server's message, or a screen's own. */
  text?: string;
}

/** What the confirm button does: the first three are red. */
export type AskAction = 'delete' | 'remove' | 'disable' | 'confirm';

export interface AskRequest {
  message: string;
  detail?: string;
  action?: AskAction;
  /** A wording of the button's own, when none of the actions says it. */
  confirmLabel?: string;
}

export interface CopyRequest {
  title: string;
  text: string;
}

export interface FeedbackState {
  toasts: Toast[];
  ask: (AskRequest & { resolve: (ok: boolean) => void }) | null;
  copy: CopyRequest | null;
}

const SUCCESS_MS = 4000;
const ERROR_MS = 7000;
/** A success this soon after the last one replaces it rather than stacking. */
const MERGE_MS = 2500;
const MAX_TOASTS = 4;

let state: FeedbackState = { toasts: [], ask: null, copy: null };
const listeners = new Set<() => void>();
const timers = new Map<number, ReturnType<typeof setTimeout>>();
let nextId = 1;
let lastSuccessAt = 0;

function set(next: Partial<FeedbackState>): void {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

export function subscribeFeedback(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getFeedback(): FeedbackState {
  return state;
}

function schedule(id: number, ms: number): void {
  const old = timers.get(id);
  if (old) clearTimeout(old);
  timers.set(id, setTimeout(() => dismiss(id), ms));
}

function dismiss(id: number): void {
  const timer = timers.get(id);
  if (timer) clearTimeout(timer);
  timers.delete(id);
  set({ toasts: state.toasts.filter((t) => t.id !== id) });
}

function push(toast: Omit<Toast, 'id'>): void {
  const now = Date.now();
  const last = state.toasts[state.toasts.length - 1];
  if (toast.kind === 'success' && last?.kind === 'success' && now - lastSuccessAt < MERGE_MS) {
    // One step, several calls: keep one popup and let it say the last thing.
    const merged = { ...last, key: toast.key, text: toast.text };
    set({ toasts: [...state.toasts.slice(0, -1), merged] });
    lastSuccessAt = now;
    schedule(merged.id, SUCCESS_MS);
    return;
  }
  const id = nextId++;
  if (toast.kind === 'success') lastSuccessAt = now;
  const toasts = [...state.toasts, { ...toast, id }];
  for (const dropped of toasts.slice(0, Math.max(0, toasts.length - MAX_TOASTS))) {
    const timer = timers.get(dropped.id);
    if (timer) clearTimeout(timer);
    timers.delete(dropped.id);
  }
  set({ toasts: toasts.slice(-MAX_TOASTS) });
  schedule(id, toast.kind === 'error' ? ERROR_MS : SUCCESS_MS);
}

export const notify = {
  done: (key: DoneKey) => push({ kind: 'success', key }),
  success: (text: string) => push({ kind: 'success', text }),
  error: (text: string) => push({ kind: 'error', text }),
  info: (text: string) => push({ kind: 'info', text }),
  dismiss,
};

/**
 * Ask before doing something. Resolves true when the person confirms, false
 * when they cancel, press Escape or click outside. A second question while one
 * is open answers the first with "no".
 */
export function ask(request: AskRequest): Promise<boolean> {
  return new Promise((resolve) => {
    state.ask?.resolve(false);
    set({ ask: { ...request, resolve } });
  });
}

export function answerAsk(ok: boolean): void {
  const current = state.ask;
  if (!current) return;
  set({ ask: null });
  current.resolve(ok);
}

export function showCopy(request: CopyRequest): void {
  set({ copy: request });
}

export function closeCopy(): void {
  set({ copy: null });
}
