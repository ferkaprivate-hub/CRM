import { type CanActivate, type ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedPrincipal } from '../../modules/auth/jwt.types';
import { msg } from '../i18n';

/**
 * Asserts the caller is the platform owner, not merely *a* platform admin.
 *
 * `PlatformAdminGuard` answers "is this a platform account at all". Once
 * somebody other than the owner can sign in to the dashboard to work the CRM,
 * that is no longer enough for registrations, organizations or support chat:
 * those need this one. A route that should be open to a CRM member says so by
 * using only `PlatformAdminGuard`.
 */
@Injectable()
export class PlatformOwnerGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const principal = context.switchToHttp().getRequest<{ principal?: AuthenticatedPrincipal }>()
      .principal;
    if (principal?.actorType !== 'admin') {
      throw new ForbiddenException(msg('auth.adminOnly'));
    }
    if (principal.adminRole !== 'owner') {
      throw new ForbiddenException(msg('auth.ownerOnly'));
    }
    return true;
  }
}
