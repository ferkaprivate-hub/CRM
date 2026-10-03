import { type CanActivate, type ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { AuthenticatedPrincipal } from '../../modules/auth/jwt.types';
import { ADMIN_ONLY_KEY, SCHOOL_ONLY_KEY, TEACHER_ACCESS_KEY } from '../decorators/access.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { msg } from '../i18n';

/**
 * Who may reach a route, beyond being signed in.
 *
 *  - `@SchoolOnly()` routes answer only to private-school organizations. The
 *    menu hides them for course centers, but hiding is not enforcement.
 *  - `@AdminOnly()` routes answer only to the `admin` role.
 *  - Teacher accounts reach only routes marked `@TeacherAccess()`. Everything
 *    else — payments, staff, settings, other classes — is closed to them by
 *    default, so a new route cannot leak to teachers by being forgotten.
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
    if (!principal) {
      // Unauthenticated: only public routes got this far, and they have no
      // school or role requirement.
      return true;
    }

    const schoolOnly = this.reflector.getAllAndOverride<boolean>(SCHOOL_ONLY_KEY, targets);
    if (schoolOnly && principal.orgType !== 'private_school') {
      throw new ForbiddenException(msg('school.onlySchools'));
    }

    const adminOnly = this.reflector.getAllAndOverride<boolean>(ADMIN_ONLY_KEY, targets);
    if (adminOnly && principal.role !== 'admin') {
      throw new ForbiddenException(msg('auth.orgAdminOnly'));
    }

    if (principal.role === 'teacher') {
      const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets);
      const allowed = this.reflector.getAllAndOverride<boolean>(TEACHER_ACCESS_KEY, targets);
      if (!allowed && !isPublic) throw new ForbiddenException(msg('auth.teacherForbidden'));
    }
    return true;
  }
}
