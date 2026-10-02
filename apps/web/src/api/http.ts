import type { ApiErrorBody, ApiErrorCode, ApiErrorDetail } from '@edu/contracts';
import { currentLanguage } from '@/i18n/language';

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

async function refreshSession(): Promise<boolean> {
  refreshInFlight ??= (async () => {
    try {
      const res = await fetch(`${BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
      });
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

  if (res.status === 401 && !isRetry && !path.startsWith('/auth/')) {
    const refreshed = await refreshSession();
    if (refreshed) return send<T>(path, options, true);
  }

  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return undefined as T;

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
};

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
