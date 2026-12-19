import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { CookieService } from '../../modules/auth/cookie.service';
import { AuthService } from '../../modules/auth/auth.service';
import { DownloadLinkService, LINK_PARAM } from '../../modules/auth/download-link.service';
import type { AccessTokenPayload } from '../../modules/auth/jwt.types';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { DOWNLOAD_LINK_KEY } from '../decorators/download-link.decorator';
import { TenantContext } from '../tenant/tenant-context';
import { msg } from '../i18n';

/**
 * Reads the access token from its httpOnly cookie, verifies it, and binds the
 * request to a tenant. A file route marked `@DownloadLink()` also takes a
 * download link (`?dl=`) in its place, for the Telegram Mini App: verified for
 * that one address, then the account is loaded exactly as for a cookie.
 *
 * Runs before the transaction interceptor on purpose: the interceptor reads the
 * organization from tenant context to decide what `app.org_id` to set, so
 * anything that establishes the tenant later is too late for RLS.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
    private readonly tenant: TenantContext,
    private readonly cookies: CookieService,
    private readonly links: DownloadLinkService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const request = context.switchToHttp().getRequest<Request & { principal?: unknown }>();

    // A link names its account and its one address, and is used instead of
    // the cookie: the phone's browser may hold a stale one of its own.
    const link = this.downloadLink(context, request);
    if (link !== undefined) {
      if (!link) throw new UnauthorizedException(msg('downloadLink.expired'));
      return this.bind(request, link, false);
    }

    const token = this.cookies.readAccess(request);

    // A public route still identifies its caller when a valid cookie is
    // present — it just does not require one. Returning early here instead
    // left `principal` undefined on every public route, so anything that then
    // compared "the caller" against "the owner" was comparing null to null and
    // finding them equal.
    if (!token) {
      if (isPublic) return true;
      throw new UnauthorizedException(msg('generic.unauthenticated'));
    }

    let payload;
    try {
      payload = this.auth.verifyAccessToken(token);
    } catch {
      // A stale cookie on a public route is simply an anonymous visitor.
      if (isPublic) return true;
      throw new UnauthorizedException(msg('auth.sessionExpired'));
    }

    return this.bind(request, payload, isPublic);
  }

  /**
   * The download link a request carries: undefined when it carries none or the
   * route takes none, null when it carries one that is no good here.
   */
  private downloadLink(context: ExecutionContext, request: Request): AccessTokenPayload | null | undefined {
    if (request.method !== 'GET') return undefined;
    const token = request.query?.[LINK_PARAM];
    if (typeof token !== 'string' || !token) return undefined;
    const takesLinks = this.reflector.getAllAndOverride<boolean>(DOWNLOAD_LINK_KEY, [context.getHandler(), context.getClass()]);
    if (!takesLinks) return undefined;
    // Gone before validation, which refuses a query parameter the route does not declare.
    delete (request.query as Record<string, unknown>)[LINK_PARAM];
    return this.links.verify(token, request.originalUrl);
  }

  private async bind(request: Request & { principal?: unknown }, payload: AccessTokenPayload, isPublic: boolean): Promise<boolean> {
    // The token is self-contained and lives 15 minutes, so this counter is the
    // only way a suspension or password change takes effect before it expires.
    const principal = await this.auth.loadPrincipal(payload.actor, payload.sub);
    if (!principal || principal.auth.tokenVersion !== payload.ver) {
      if (isPublic) return true;
      throw new UnauthorizedException(msg('auth.sessionInvalid'));
    }

    request.principal = {
      id: principal.auth.id,
      actorType: principal.auth.actorType,
      organizationId: principal.auth.organizationId,
      tokenVersion: principal.auth.tokenVersion,
      role: principal.auth.role,
      orgType: principal.auth.orgType,
      adminRole: principal.auth.adminRole,
      grants: principal.auth.grants,
      isDirector: principal.auth.isDirector,
    };

    this.tenant.setPrincipal({
      organizationId: principal.auth.organizationId,
      actorType: principal.auth.actorType,
      actorId: principal.auth.id,
      role: principal.auth.role,
      orgType: principal.auth.orgType,
    });

    return true;
  }
}
