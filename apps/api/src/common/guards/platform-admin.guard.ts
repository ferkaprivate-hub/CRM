import { type CanActivate, type ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedPrincipal } from '../../modules/auth/jwt.types';
import { msg } from '../i18n';

/**
 * Asserts the caller is a platform admin.
 *
 * Checks the actor discriminator rather than "has no organization": those are
 * not the same claim, and conflating them would let a malformed org token
 * through.
 */
@Injectable()
export class PlatformAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const principal = context.switchToHttp().getRequest<{ principal?: AuthenticatedPrincipal }>()
      .principal;
    if (principal?.actorType !== 'admin') {
      throw new ForbiddenException(msg('auth.adminOnly'));
    }
    return true;
  }
}
