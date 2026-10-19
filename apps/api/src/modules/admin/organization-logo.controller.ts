import { Controller, Get, NotFoundException, Res } from '@nestjs/common';
import type { Response } from 'express';
import { AnyUser } from '../../common/decorators/access.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { msg } from '../../common/i18n';
import type { AuthenticatedPrincipal } from '../auth/jwt.types';
import { OrganizationLogoService } from './organization-logo.service';

/**
 * The browser asks for the logo as `…/logo?v=<logoUpdatedAt>`, so a new upload
 * is a new URL and the old one may be cached for good.
 */
export function sendLogo(res: Response, logo: { buffer: Buffer; contentType: string }): void {
  res.setHeader('Content-Type', logo.contentType);
  res.setHeader('Content-Length', String(logo.buffer.length));
  res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
  res.end(logo.buffer);
}

/** An organization's people read their own logo; setting it is the platform's (`AdminController`). */
@Controller('organization')
export class OrganizationLogoController {
  constructor(private readonly logos: OrganizationLogoService) {}

  @AnyUser()
  @Get('logo')
  async logo(@CurrentUser() principal: AuthenticatedPrincipal, @Res() res: Response): Promise<void> {
    // An admin token passes the organization guard but belongs to no organization.
    if (principal.actorType !== 'user' || !principal.organizationId) {
      throw new NotFoundException(msg('notFound.organization'));
    }
    sendLogo(res, await this.logos.read(principal.organizationId));
  }
}
