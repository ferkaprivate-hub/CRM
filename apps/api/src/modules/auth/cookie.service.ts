import { Inject, Injectable } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';

export const CSRF_COOKIE = 'csrf_token';

/**
 * Every value a raw `Cookie` header carries under `name`, in the order sent.
 *
 * A browser can hold two cookies with one name — a host's own and its parent
 * domain's — and sends both; cookie-parser keeps only the first.
 */
export function cookieValues(raw: string | undefined, name: string): string[] {
  if (!raw) return [];
  const values: string[] = [];
  for (const part of raw.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0 || part.slice(0, eq).trim() !== name) continue;
    let value = part.slice(eq + 1).trim();
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    try {
      values.push(decodeURIComponent(value));
    } catch {
      values.push(value);
    }
  }
  return values;
}

/**
 * Auth cookies.
 *
 * The tokens are httpOnly, so no script can read them — that is the whole
 * reason for moving off a JS-visible token, and it means XSS can no longer
 * exfiltrate a session.
 *
 * The refresh cookie is scoped to `/api/auth`, so it is not attached to the
 * hundreds of ordinary requests that have no use for it; only the refresh and
 * logout endpoints ever see it.
 *
 * SameSite=Lax still allows a top-level cross-site POST, so a readable CSRF
 * cookie is echoed back in a header and compared. That one is deliberately NOT
 * httpOnly — the client has to read it to send it.
 *
 * **One session per deployment** (the owner's decision of 2026-12-09). Test
 * used to set its cookies on `Domain=eduway.uz` under production's names, so a
 * browser held one session for both sites, and signing in, or a failed renewal,
 * on one ended the other's. Test now sets them on its own host
 * (`COOKIE_DOMAIN` empty) with `COOKIE_NAME_PREFIX=test_` on the access and
 * refresh cookies; production keeps its plain names and domain, so nobody
 * there is signed out by the change. The CSRF cookie keeps its name for the
 * web and mobile clients, which read it by name: where production's is sent
 * beside test's, `CsrfGuard` accepts the header if it matches either.
 */
@Injectable()
export class CookieService {
  /** This deployment's cookie names. */
  readonly accessName: string;
  readonly refreshName: string;

  constructor(@Inject(ENV) private readonly env: Env) {
    const prefix = env.COOKIE_NAME_PREFIX ?? '';
    this.accessName = `${prefix}access_token`;
    this.refreshName = `${prefix}refresh_token`;
  }

  private base() {
    return {
      httpOnly: true,
      sameSite: 'lax' as const,
      secure: this.env.COOKIE_SECURE,
      domain: this.env.COOKIE_DOMAIN || undefined,
    };
  }

  /** The access token an HTTP request carries. */
  readAccess(req: Pick<Request, 'cookies'>): string | null {
    return (req.cookies?.[this.accessName] as string | undefined) ?? null;
  }

  /** The access token in a raw `Cookie` header: a socket handshake has no cookie-parser. */
  readAccessFromHeader(raw: string | undefined): string | null {
    return cookieValues(raw, this.accessName)[0] ?? null;
  }

  readRefresh(req: Pick<Request, 'cookies'>): string | null {
    return (req.cookies?.[this.refreshName] as string | undefined) ?? null;
  }

  setAccess(res: Response, token: string, maxAgeMs: number): void {
    res.cookie(this.accessName, token, { ...this.base(), path: '/api', maxAge: maxAgeMs });
  }

  setRefresh(res: Response, token: string, expiresAt: Date): void {
    res.cookie(this.refreshName, token, {
      ...this.base(),
      path: '/api/auth',
      expires: expiresAt,
    });
  }

  setCsrf(res: Response, token: string, maxAgeMs: number): void {
    res.cookie(CSRF_COOKIE, token, {
      httpOnly: false,
      sameSite: 'lax',
      secure: this.env.COOKIE_SECURE,
      domain: this.env.COOKIE_DOMAIN || undefined,
      path: '/',
      maxAge: maxAgeMs,
    });
  }

  clearAll(res: Response): void {
    const opts = { ...this.base() };
    res.clearCookie(this.accessName, { ...opts, path: '/api' });
    res.clearCookie(this.refreshName, { ...opts, path: '/api/auth' });
    res.clearCookie(CSRF_COOKIE, { ...opts, httpOnly: false, path: '/' });
  }
}
