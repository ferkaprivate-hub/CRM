import { type CanActivate, type ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { can } from '@edu/contracts';
import type { AuthenticatedPrincipal } from '../../modules/auth/jwt.types';
import { PLATFORM_PERMISSION_KEY } from '../decorators/access.decorator';
import { msg } from '../i18n';

/**
 * Asserts the caller is a platform admin allowed this route.
 *
 * Checks the actor discriminator rather than "has no organization": those are
 * not the same claim, and conflating them would let a malformed org token
 * through. Then the owner passes everything; a team member needs one of the
 * route's `@PlatformPermissionOf(...)` permissions, and a route without any is
 * the owner's alone — closed by default, like organization routes.
 */
@Injectable()
export class PlatformAdminGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const principal = context.switchToHttp().getRequest<{ principal?: AuthenticatedPrincipal }>()
      .principal;
    if (principal?.actorType !== 'admin') {
      throw new ForbiddenException(msg('auth.adminOnly'));
    }
    if (principal.grants.all) return true;

    const wanted = this.reflector.getAllAndOverride<string[] | undefined>(PLATFORM_PERMISSION_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (wanted && can(principal.grants, ...wanted)) return true;
    throw new ForbiddenException(wanted ? msg('auth.permissionDenied') : msg('auth.ownerOnly'));
  }
}
