import { type CallHandler, type ExecutionContext, Injectable, type NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { type Observable, tap } from 'rxjs';
import { TenantContext } from '../tenant/tenant-context';
import { AUDIT_LOG_KEY, type AuditLogOptions } from './audit.decorator';

/**
 * Stages an audit row for handlers marked with `@AuditLog`.
 *
 * The row is pushed into a per-request buffer rather than written here, because
 * it must land inside the same transaction as the mutation it describes —
 * TransactionInterceptor flushes the buffer immediately before COMMIT. Writing
 * it directly would let a rolled-back change leave behind a log entry claiming
 * it happened.
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly tenant: TenantContext,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const options = this.reflector.get<AuditLogOptions>(AUDIT_LOG_KEY, context.getHandler());
    if (!options) return next.handle();

    return next.handle().pipe(
      tap((result) => {
        // Only on success: the tap's error path is deliberately not handled, so
        // a failed handler stages nothing.
        const described = options.describe(result);
        if (!described) return;
        this.tenant.pushAudit({
          entityType: options.entityType,
          action: described.action ?? options.action,
          entityId: described.entityId,
          entityName: described.entityName,
          description: described.description,
          metadata: described.metadata ?? null,
        });
      }),
    );
  }
}
