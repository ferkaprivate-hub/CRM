import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { TenantContext } from '../../common/tenant/tenant-context';

/**
 * Stands in for the JWT guard until Stage 4 exists, binding the request to
 * whatever organization the `x-debug-org-id` header names.
 *
 * Middleware, not a guard, for the same reason the real guard will be ordered
 * ahead of the transaction interceptor: the interceptor reads the organization
 * to decide what `app.org_id` to set, so it has to be in context before that.
 *
 * Never registered when NODE_ENV is production.
 */
@Injectable()
export class DebugOrgMiddleware implements NestMiddleware {
  constructor(private readonly tenant: TenantContext) {}

  use(req: Request, _res: Response, next: NextFunction): void {
    const orgId = req.headers['x-debug-org-id'] as string | undefined;
    if (orgId) {
      this.tenant.setPrincipal({
        organizationId: orgId,
        actorType: 'user',
        actorId: '00000000-0000-0000-0000-0000000000ff',
      });
    }
    next();
  }
}
