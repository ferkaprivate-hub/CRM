import { SetMetadata } from '@nestjs/common';

export const TEACHER_ACCESS_KEY = 'teacherAccess';
export const SCHOOL_ONLY_KEY = 'schoolOnly';
export const ADMIN_ONLY_KEY = 'adminOnly';

/**
 * Opens a route (or a whole controller) to teacher accounts.
 *
 * Teachers are closed out by default and let in per route — the same direction
 * as authentication. A new endpoint nobody thought about is then unreachable
 * for a teacher rather than quietly exposing finances or other classes.
 * Opening a route is not the whole check: services still limit a teacher to
 * their own classes and subjects.
 */
export const TeacherAccess = () => SetMetadata(TEACHER_ACCESS_KEY, true);

/** Restricts a route (or controller) to private-school organizations. */
export const SchoolOnly = () => SetMetadata(SCHOOL_ONLY_KEY, true);

/**
 * Restricts a route to org accounts with the `admin` role.
 *
 * The first place `users.role` is actually enforced rather than merely
 * stored. Use it only where the distinction is real — handing work to
 * somebody is the boss's job — because every route that takes this becomes a
 * route an ordinary member silently cannot use.
 */
export const AdminOnly = () => SetMetadata(ADMIN_ONLY_KEY, true);
