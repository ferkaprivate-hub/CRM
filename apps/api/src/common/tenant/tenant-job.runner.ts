import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { OrgType } from '@edu/contracts';
import { TenantContext, createTenantStore } from './tenant-context';

/**
 * Run background work as one organization, the way a request runs.
 *
 * A timer has no request behind it, so nothing has bound a tenant or set
 * `app.org_id`, and RLS would hand every tenant-scoped query nothing. This
 * does what the context middleware and `TransactionInterceptor` do for a
 * request: binds the organization in `TenantContext`, opens one transaction as
 * `crm_app`, sets `app.org_id` on it for that transaction only, and hands its
 * manager to the tenant repositories. Every tenant-scoped service then works
 * unchanged, with all four isolation layers in force.
 *
 * Keep the work short: the transaction holds a connection until `fn` returns,
 * so a slow call to the outside world belongs between two runs, not inside one.
 */
@Injectable()
export class TenantJobRunner {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly tenant: TenantContext,
  ) {}

  run<T>(organization: { id: string; type: OrgType }, fn: () => Promise<T>): Promise<T> {
    const store = createTenantStore({
      requestId: `job-${randomUUID()}`,
      organizationId: organization.id,
      orgType: organization.type,
    });
    return this.tenant.run(store, async () => {
      const runner = this.dataSource.createQueryRunner();
      await runner.connect();
      try {
        await runner.startTransaction();
        await runner.query(`SELECT set_config('app.org_id', $1, true)`, [organization.id]);
        this.tenant.setManager(runner.manager);
        const result = await fn();
        await runner.commitTransaction();
        return result;
      } catch (error) {
        if (runner.isTransactionActive) await runner.rollbackTransaction();
        throw error;
      } finally {
        this.tenant.setManager(undefined);
        await runner.release();
      }
    });
  }
}
