import type { ApiErrorBody, ApiErrorCode, ApiErrorDetail } from '@edu/contracts';
import { currentLanguage } from '@/i18n/language';
import { notify, type DoneKey } from '@/lib/feedback';

const BASE = '/api';
const CSRF_COOKIE = 'csrf_token';

/** A failed request, carrying the server's structured error. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
    readonly details: ApiErrorDetail[] = [],
    readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** True when the caller should be sent back to the sign-in screen. */
  get isAuthError(): boolean {
    return this.code === 'UNAUTHENTICATED';
  }
}

function readCookie(name: string): string | null {
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

/**
 * The in-flight refresh, shared by every caller.
 *
 * This is a correctness requirement, not an optimisation. When the access
 * cookie expires, every request in flight 401s at once — the student detail
 * screen alone fires seven. Without this, each one would POST /auth/refresh
 * with the same token; the first rotates it and the rest look exactly like a
 * replayed token, which revokes the whole family and signs the user out
 * mid-session. One shared promise means one rotation.
 */
let refreshInFlight: Promise<boolean> | null = null;

const sessionEndedListeners = new Set<() => void>();

/**
 * Hear when the session has ended under the person: a request was refused and
 * the server refused to renew it too (the refresh token expired, was revoked,
 * or the cookies were cleared). Not for a dropped connection, which says
 * nothing about the session. `AuthProvider` takes the person to sign-in.
 * Returns the unsubscribe.
 */
export function onSessionEnded(listener: () => void): () => void {
  sessionEndedListeners.add(listener);
  return () => {
    sessionEndedListeners.delete(listener);
  };
}

async function refreshSession(): Promise<boolean> {
  refreshInFlight ??= (async () => {
    try {
      const res = await fetch(`${BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
      });
      // Told once per refresh, however many requests were waiting on it.
      if (res.status === 401 || res.status === 403) sessionEndedListeners.forEach((listener) => listener());
      return res.ok;
    } catch {
      return false;
    } finally {
      // Cleared in a microtask so callers that awaited this promise all see
      // the same result before the next 401 can start a new refresh.
      queueMicrotask(() => {
        refreshInFlight = null;
      });
    }
  })();
  return refreshInFlight;
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  /** Multipart bodies are passed through untouched. */
  formData?: FormData;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /** Answer with the file itself (and its name) instead of parsing JSON. */
  asBlob?: boolean;
}

/** A file the API sent back, with the name it suggested. */
export interface DownloadedFile {
  blob: Blob;
  fileName: string | null;
}

/** The name from `Content-Disposition`, preferring the UTF-8 form. */
function fileNameOf(res: Response): string | null {
  const header = res.headers.get('Content-Disposition') ?? '';
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (utf8) {
    try {
      return decodeURIComponent(utf8[1]);
    } catch {
      // fall through to the plain form
    }
  }
  return /filename="?([^";]+)"?/i.exec(header)?.[1] ?? null;
}

async function parseError(res: Response): Promise<ApiError> {
  let body: ApiErrorBody | null = null;
  try {
    body = (await res.json()) as ApiErrorBody;
  } catch {
    // Not JSON — fall through to a generic message.
  }
  const err = body?.error;
  return new ApiError(
    res.status,
    err?.code ?? 'INTERNAL',
    err?.message ?? `Request failed (${res.status})`,
    err?.details ?? [],
    err?.requestId,
  );
}

/**
 * Whether a 401 from `path` is worth a refresh. The sign-in endpoints answer
 * for the session itself, so their 401 is the answer; `/auth/me` is the
 * exception. It is what a page load asks first, and once the 15-minute access
 * cookie had expired it sent people to sign in with a refresh token good for
 * 30 days, and without the "session ended" note. The mobile app renews on it
 * too.
 */
function renews(path: string): boolean {
  return !path.startsWith('/auth/') || path === '/auth/me';
}

async function send<T>(path: string, options: RequestOptions, isRetry = false): Promise<T> {
  const method = options.method ?? 'GET';
  // The language on screen, not the browser's preference: the API answers
  // errors in it, and the two can differ once someone uses the switcher.
  const headers: Record<string, string> = {
    'Accept-Language': currentLanguage(),
    ...options.headers,
  };

  if (method !== 'GET' && method !== 'HEAD') {
    // Double-submit CSRF: the readable cookie echoed back as a header, which a
    // cross-origin page cannot do.
    const csrf = readCookie(CSRF_COOKIE);
    if (csrf) headers['X-CSRF-Token'] = csrf;
  }

  let body: BodyInit | undefined;
  if (options.formData) {
    // Never set Content-Type for FormData — the boundary has to come from the
    // browser.
    body = options.formData;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }

  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body,
    signal: options.signal,
    // The tokens are httpOnly, so they are only ever sent by the browser.
    credentials: 'include',
  });

  if (res.status === 401 && !isRetry && renews(path)) {
    const refreshed = await refreshSession();
    if (refreshed) return send<T>(path, options, true);
  }

  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return undefined as T;
  if (options.asBlob) return { blob: await res.blob(), fileName: fileNameOf(res) } as T;

  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export const http = {
  get: <T>(path: string, signal?: AbortSignal) => send<T>(path, { method: 'GET', signal }),
  post: <T>(path: string, body?: unknown) => send<T>(path, { method: 'POST', body }),
  patch: <T>(path: string, body?: unknown) => send<T>(path, { method: 'PATCH', body }),
  put: <T>(path: string, body?: unknown) => send<T>(path, { method: 'PUT', body }),
  delete: <T>(path: string) => send<T>(path, { method: 'DELETE' }),
  upload: <T>(path: string, formData: FormData) => send<T>(path, { method: 'POST', formData }),
  /** GET a file. Goes through the same refresh-on-401 as everything else. */
  download: (path: string) => send<DownloadedFile>(path, { method: 'GET', asBlob: true }),
};

/** Hand a downloaded file to the browser's save dialog. */
export function saveFile(file: DownloadedFile, fallbackName: string): void {
  const url = URL.createObjectURL(file.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.fileName ?? fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Give the browser a moment to start the download before the URL goes.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Build a query string, dropping empty values so keys stay stable. */
export function qs(params: Record<string, unknown>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const str = search.toString();
  return str ? `?${str}` : '';
}

/**
 * A write whose success the person should see: once it resolves, the popup
 * for `key` appears ("Saqlandi", "O‘chirildi"…). The API clients wrap each
 * save, add and delete in this, so no screen has to remember to; previews,
 * checks, sign-in and background calls are left unwrapped and stay silent. A
 * failure throws as before and shows nothing here: the screen reports it.
 */
export function announce<A extends unknown[], R>(key: DoneKey, call: (...args: A) => Promise<R>): (...args: A) => Promise<R> {
  return async (...args: A) => {
    const result = await call(...args);
    notify.done(key);
    return result;
  };
}
