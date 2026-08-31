import { timingSafeEqual } from 'node:crypto';
import { type CanActivate, type ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { CSRF_COOKIE } from '../../modules/auth/cookie.service';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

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

    const cookie = request.cookies?.[CSRF_COOKIE];
    const header = request.headers['x-csrf-token'];
    const headerValue = Array.isArray(header) ? header[0] : header;

    if (!cookie || !headerValue) {
      throw new ForbiddenException('Missing CSRF token. Refresh the page and try again.');
    }

    const a = Buffer.from(cookie);
    const b = Buffer.from(headerValue);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new ForbiddenException('Invalid CSRF token. Refresh the page and try again.');
    }
    return true;
  }
}
