import { timingSafeEqual } from 'node:crypto';
import { type CanActivate, type ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { CSRF_COOKIE, cookieValues } from '../../modules/auth/cookie.service';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { msg } from '../i18n';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Double-submit CSRF check on every state-changing request.
 *
 * SameSite=Lax blocks cross-site XHR but still permits a top-level cross-site
 * form POST, which is enough to trigger a mutation with the user's cookies
 * attached. The readable CSRF cookie has to be echoed in a header, which a
 * cross-origin page cannot do.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;

    const request = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(request.method)) return true;

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    // Every CSRF cookie the request carries, not only the first: on
    // test.eduway.uz a browser that has visited eduway.uz also sends
    // production's `csrf_token` (Domain=eduway.uz) beside test's own, and which
    // of the two comes first, to the page or to cookie-parser, is the browser's
    // choice. Matching either keeps the check's meaning: a cross-site page can
    // read none of them, so it still cannot produce the header.
    const cookies = cookieValues(request.headers.cookie, CSRF_COOKIE);
    const header = request.headers['x-csrf-token'];
    const headerValue = Array.isArray(header) ? header[0] : header;

    if (cookies.length === 0 || !headerValue) {
      throw new ForbiddenException(msg('auth.csrfMissing'));
    }

    const b = Buffer.from(headerValue);
    const matches = cookies.some((cookie) => {
      const a = Buffer.from(cookie);
      return a.length === b.length && timingSafeEqual(a, b);
    });
    if (!matches) {
      throw new ForbiddenException(msg('auth.csrfInvalid'));
    }
    return true;
  }
}
