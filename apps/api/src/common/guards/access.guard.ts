import { type CanActivate, type ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { can } from '@edu/contracts';
import type { AuthenticatedPrincipal } from '../../modules/auth/jwt.types';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { PlatformAdminGuard } from './platform-admin.guard';
import {
  ANY_ACTOR_KEY,
  ANY_USER_KEY,
  CENTRE_ONLY_KEY,
  DIRECTOR_ONLY_KEY,
  PERMISSION_KEY,
  SCHOOL_ONLY_KEY,
} from '../decorators/access.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { msg } from '../i18n';

/**
 * Who may reach an organization route, beyond being signed in.
 *
 *  - `@SchoolOnly()` routes answer only to private schools. The menu hides
 *    them for course centres, but hiding is not enforcement.
 *  - `@CentreOnly()` routes answer only to course centres, the same way round.
 *  - `@DirectorOnly()` routes answer only to the organization's director.
 *  - `@Permission(...)` routes need one of the listed permissions in the
 *    caller's role. The director holds every permission.
 *  - `@AnyUser()` routes are open to every signed-in account.
 *  - Anything else is the **director's alone**. Closed by default, so a route
 *    that nobody annotated is unreachable rather than open to every role.
 *
 * Platform admins pass only public routes, routes marked `@AnyActor()`, and
 * their own routes (which carry `PlatformAdminGuard` and are judged there).
 * An admin token has no organization, so every other route refuses it here
 * rather than failing deep inside with a 500.
 *
 * Runs after `JwtAuthGuard`, which puts the principal on the request.
 */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const targets = [context.getHandler(), context.getClass()];

    const principal = context.switchToHttp().getRequest<Request & { principal?: AuthenticatedPrincipal }>()
      .principal;
    // Unauthenticated: only public routes got this far.
    if (!principal) return true;
    if (principal.actorType !== 'user') {
      // A platform admin: its own routes carry PlatformAdminGuard, which
      // decides; a few shared ones are marked @AnyActor. Anything else is an
      // organization route it has no organization for.
      if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;
      if (this.reflector.getAllAndOverride<boolean>(ANY_ACTOR_KEY, targets)) return true;
      const guards = this.reflector.getAllAndMerge<unknown[]>(GUARDS_METADATA, targets) ?? [];
      if (guards.includes(PlatformAdminGuard)) return true;
      throw new ForbiddenException(msg('auth.organizationOnly'));
    }

    const schoolOnly = this.reflector.getAllAndOverride<boolean>(SCHOOL_ONLY_KEY, targets);
    if (schoolOnly && principal.orgType !== 'private_school') {
      throw new ForbiddenException(msg('school.onlySchools'));
    }

    const centreOnly = this.reflector.getAllAndOverride<boolean>(CENTRE_ONLY_KEY, targets);
    if (centreOnly && principal.orgType !== 'course_center') {
      throw new ForbiddenException(msg('school.onlyCentres'));
    }

    if (this.reflector.getAllAndOverride<boolean>(DIRECTOR_ONLY_KEY, targets)) {
      if (!principal.isDirector) throw new ForbiddenException(msg('auth.directorOnly'));
      return true;
    }

    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;
    if (principal.grants.all) return true;

    const wanted = this.reflector.getAllAndOverride<string[] | undefined>(PERMISSION_KEY, targets);
    if (wanted) {
      if (can(principal.grants, ...wanted)) return true;
      throw new ForbiddenException(msg('auth.permissionDenied'));
    }
    if (this.reflector.getAllAndOverride<boolean>(ANY_USER_KEY, targets)) return true;

    throw new ForbiddenException(msg('auth.permissionDenied'));
  }
}
