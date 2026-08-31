import { randomUUID } from 'node:crypto';
import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { TenantContext, createTenantStore } from '../tenant/tenant-context';

/**
 * Opens the AsyncLocalStorage scope for the request.
 *
 * Runs as middleware rather than an interceptor because it must wrap
 * *everything* downstream — guards included. The JWT guard is what fills in the
 * organization and actor, and it needs a store to write into by the time it
 * runs.
 */
@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  constructor(private readonly tenant: TenantContext) {}

  use(req: Request, res: Response, next: NextFunction): void {
    const requestId = (req.headers['x-request-id'] as string | undefined) ?? randomUUID();
    res.setHeader('x-request-id', requestId);
    this.tenant.run(createTenantStore({ requestId }), () => next());
  }
}
