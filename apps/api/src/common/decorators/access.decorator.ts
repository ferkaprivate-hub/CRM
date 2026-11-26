import { SetMetadata } from '@nestjs/common';
import type { OrgPermission, PlatformPermission } from '@edu/contracts';

export const SCHOOL_ONLY_KEY = 'schoolOnly';
export const CENTRE_ONLY_KEY = 'centreOnly';
export const PERMISSION_KEY = 'orgPermission';
export const ANY_USER_KEY = 'anyUser';
export const DIRECTOR_ONLY_KEY = 'directorOnly';
export const PLATFORM_PERMISSION_KEY = 'platformPermission';
export const ANY_ACTOR_KEY = 'anyActor';

/**
 * Also open to platform admins: the account's own profile and password,
 * notifications, support chat and uploads, which both kinds of account use.
 * Every other organization route refuses an admin token (`AccessGuard`) —
 * it has no organization to work in, and used to fail with a 500 instead.
 */
export const AnyActor = () => SetMetadata(ANY_ACTOR_KEY, true);

/** Restricts a route (or controller) to private-school organizations. */
export const SchoolOnly = () => SetMetadata(SCHOOL_ONLY_KEY, true);

/** Restricts a route (or controller) to course centres. */
export const CentreOnly = () => SetMetadata(CENTRE_ONLY_KEY, true);

/**
 * The organization permission a route needs. Several mean **any one of them**:
 * a list of groups is wanted by the Groups screen, by a student's enrolment
 * picker and by the payments filter, and holding any of those menus is reason
 * enough to read it. Writes name exactly one action.
 *
 * Routes are closed by default: a route with neither this nor `@AnyUser()` is
 * the director's alone. A new endpoint nobody thought about is therefore
 * unreachable rather than quietly open to every role.
 */
export const Permission = (...permissions: OrgPermission[]) => SetMetadata(PERMISSION_KEY, permissions);

/**
 * Open to every signed-in organization account, whatever its role — the
 * account's own profile, notifications, support chat, and the small lookups
 * (branches, payment methods, the school calendar) that every screen needs.
 */
export const AnyUser = () => SetMetadata(ANY_USER_KEY, true);

/** The organization's director alone — managing roles is the obvious case. */
export const DirectorOnly = () => SetMetadata(DIRECTOR_ONLY_KEY, true);

/**
 * The platform permission a route needs (any one of them). Read by
 * `PlatformAdminGuard`; a platform route without it is the owner's alone.
 */
export const PlatformPermissionOf = (...permissions: PlatformPermission[]) =>
  SetMetadata(PLATFORM_PERMISSION_KEY, permissions);
