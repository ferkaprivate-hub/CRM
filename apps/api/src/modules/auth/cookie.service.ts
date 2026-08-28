import { Inject, Injectable } from '@nestjs/common';
import type { Response } from 'express';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';

export const ACCESS_COOKIE = 'access_token';
export const REFRESH_COOKIE = 'refresh_token';
export const CSRF_COOKIE = 'csrf_token';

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
 */
@Injectable()
export class CookieService {
  constructor(@Inject(ENV) private readonly env: Env) {}

  private base() {
    return {
      httpOnly: true,
      sameSite: 'lax' as const,
      secure: this.env.COOKIE_SECURE,
      domain: this.env.COOKIE_DOMAIN || undefined,
    };
  }

  setAccess(res: Response, token: string, maxAgeMs: number): void {
    res.cookie(ACCESS_COOKIE, token, { ...this.base(), path: '/api', maxAge: maxAgeMs });
  }

  setRefresh(res: Response, token: string, expiresAt: Date): void {
    res.cookie(REFRESH_COOKIE, token, {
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
    res.clearCookie(ACCESS_COOKIE, { ...opts, path: '/api' });
    res.clearCookie(REFRESH_COOKIE, { ...opts, path: '/api/auth' });
    res.clearCookie(CSRF_COOKIE, { ...opts, httpOnly: false, path: '/' });
  }
}
