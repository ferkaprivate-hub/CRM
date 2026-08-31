import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Opts a route out of authentication.
 *
 * Authentication is on by default and switched off per route, never the other
 * way round: a new endpoint that nobody remembers to protect is then closed
 * rather than open.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
