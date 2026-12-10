import { createHmac } from 'node:crypto';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { DownloadLinkDto } from '@edu/contracts';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';
import { msg } from '../../common/i18n';
import type { AccessTokenPayload, AuthenticatedPrincipal } from './jwt.types';

/** Long enough to answer Telegram's "download this file?" question; short enough not to matter in a log. */
const LINK_TTL_SECONDS = 5 * 60;

/** The query parameter the link travels in. */
export const LINK_PARAM = 'dl';

interface LinkPayload extends AccessTokenPayload {
  /** The one address the link opens: the API path without `/api`, with its query. */
  path: string;
}

const BASE = 'http://api.local';

/**
 * Download links: a file the browser cannot fetch with its own cookies.
 *
 * The Telegram Mini App runs in a webview that cannot save a file. Telegram
 * saves it instead (`downloadFile`), or the phone's browser opens it, and
 * neither has the webview's cookies. So the signed-in page asks for a link
 * first: a token for this account, this one address and five minutes,
 * accepted only by GET routes marked `@DownloadLink()`. The guard then loads
 * the account exactly as for a cookie, so permissions, the tenant and RLS
 * apply as they always do, and signing out everywhere (`tokenVersion`) kills
 * a link like any session.
 *
 * Signed with a key derived from the access secret, never the access secret
 * itself, so a link is not an access token and an access token is not a link.
 */
@Injectable()
export class DownloadLinkService {
  private readonly secret: string;

  constructor(
    private readonly jwt: JwtService,
    @Inject(ENV) env: Env,
  ) {
    this.secret = createHmac('sha256', env.JWT_ACCESS_SECRET).update('eduway:download-link').digest('base64url');
  }

  /** A link to `path` (an API path without `/api`) for this account. */
  create(principal: AuthenticatedPrincipal, path: string): DownloadLinkDto {
    const normalized = DownloadLinkService.normalize(path);
    if (!normalized) throw new BadRequestException(msg('downloadLink.badPath'));
    const payload: LinkPayload = {
      sub: principal.id,
      actor: principal.actorType,
      orgId: principal.organizationId,
      ver: principal.tokenVersion,
      path: normalized,
    };
    const token = this.jwt.sign(payload, { secret: this.secret, expiresIn: LINK_TTL_SECONDS });
    const separator = normalized.includes('?') ? '&' : '?';
    return {
      url: `/api${normalized}${separator}${LINK_PARAM}=${token}`,
      expiresAt: new Date(Date.now() + LINK_TTL_SECONDS * 1000).toISOString(),
    };
  }

  /**
   * The account a link speaks for, when it was made for the address it came
   * in on (`originalUrl`, `/api/...`); null otherwise. Throws nothing.
   */
  verify(token: string, originalUrl: string): AccessTokenPayload | null {
    let payload: LinkPayload;
    try {
      payload = this.jwt.verify<LinkPayload>(token, { secret: this.secret });
    } catch {
      return null;
    }
    const url = new URL(originalUrl, BASE);
    if (!url.pathname.startsWith('/api/')) return null;
    url.pathname = url.pathname.slice(4);
    const here = DownloadLinkService.normalize(`${url.pathname}${url.search}`);
    if (!here || here !== payload.path) return null;
    return { sub: payload.sub, actor: payload.actor, orgId: payload.orgId, ver: payload.ver };
  }

  /**
   * One spelling of an address, so the one signed and the one requested
   * compare equal: parsed, the link's own parameter dropped, the query
   * re-encoded. Null for anything that is not a plain path on this API.
   */
  static normalize(path: string): string | null {
    if (typeof path !== 'string' || path.length > 1000 || !path.startsWith('/') || path.startsWith('//') || path.includes('\\')) {
      return null;
    }
    let url: URL;
    try {
      url = new URL(path, BASE);
    } catch {
      return null;
    }
    if (url.origin !== BASE || url.pathname.startsWith('/api/')) return null;
    url.searchParams.delete(LINK_PARAM);
    url.hash = '';
    return `${url.pathname}${url.search}`;
  }
}
