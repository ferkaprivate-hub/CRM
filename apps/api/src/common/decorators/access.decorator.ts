import { SetMetadata } from '@nestjs/common';

export const TEACHER_ACCESS_KEY = 'teacherAccess';
export const SCHOOL_ONLY_KEY = 'schoolOnly';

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
