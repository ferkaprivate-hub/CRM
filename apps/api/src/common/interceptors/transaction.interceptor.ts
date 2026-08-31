import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { from, type Observable } from 'rxjs';
import { ActionLog } from '../../database/entities';
import { TenantContext } from '../tenant/tenant-context';

/** Verbs that never mutate, and so never need a transaction. */
const READ_ONLY_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Opens one transaction per mutating request and pins the tenant to it.
 *
 * `set_config('app.org_id', ..., true)` is transaction-local — the `true`
 * matters. The setting has to live on the *same* connection that then runs the
 * queries, which is why everything downstream must use the EntityManager this
 * interceptor puts into tenant context rather than the pooled DataSource. A
 * query that escapes to another connection has no `app.org_id`, and the RLS
 * policies will return zero rows for it.
 *
 * Read requests get the same setting applied on a query runner without opening
 * a write transaction.
 */
@Injectable()
export class TransactionInterceptor implements NestInterceptor {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly tenant: TenantContext,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();

    const request = context.switchToHttp().getRequest<{ method: string }>();
    const readOnly = READ_ONLY_METHODS.has(request.method);

    return from(this.runInTransaction(readOnly, next));
  }

  private async runInTransaction(readOnly: boolean, next: CallHandler): Promise<unknown> {
    const organizationId = this.tenant.organizationId;
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();

    try {
      if (!readOnly) await queryRunner.startTransaction();

      if (organizationId) {
        // Parameterised, not interpolated: this value comes from a JWT and
        // lands in a SET, which is not somewhere to concatenate strings.
        await queryRunner.query(`SELECT set_config('app.org_id', $1, $2)`, [
          organizationId,
          !readOnly,
        ]);
      }

      this.tenant.setManager(queryRunner.manager);

      const result = await lastValueFromHandler(next);

      if (!readOnly) {
        // Audit rows are flushed inside the same transaction as the mutation
        // they describe, so a rolled-back change cannot leave a log claiming it
        // happened.
        await this.flushAudits(queryRunner.manager, organizationId);
        await queryRunner.commitTransaction();
      }

      return result;
    } catch (error) {
      if (queryRunner.isTransactionActive) await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      this.tenant.setManager(undefined);
      await queryRunner.release();
    }
  }

  private async flushAudits(
    manager: import('typeorm').EntityManager,
    organizationId: string | null,
  ): Promise<void> {
    const entries = this.tenant.takeAudits();
    if (entries.length === 0 || !organizationId) return;

    const actor = this.tenant.actor;
    // Built as concrete instances rather than plain objects: TypeORM's
    // DeepPartial cannot describe the free-form `jsonb` metadata column, and
    // this keeps the call typed without a cast.
    const rows = entries.map((e) => {
      const row = new ActionLog();
      row.organizationId = organizationId;
      row.entityType = e.entityType;
      row.entityId = e.entityId;
      row.entityName = e.entityName;
      row.action = e.action;
      row.description = e.description;
      row.metadata = e.metadata ?? null;
      row.actorType = actor?.type ?? null;
      row.actorId = actor?.id ?? null;
      return row;
    });
    await manager.save(rows);
  }
}

/** Await a Nest handler's observable as a promise, preserving errors. */
function lastValueFromHandler(next: CallHandler): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let value: unknown;
    let settled = false;
    next.handle().subscribe({
      next: (v) => {
        value = v;
      },
      error: (err) => {
        settled = true;
        reject(err);
      },
      complete: () => {
        if (!settled) resolve(value);
      },
    });
  });
}
