import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  DataSource,
  type EntitySubscriberInterface,
  type InsertEvent,
  type RemoveEvent,
  type UpdateEvent,
} from 'typeorm';
import { TenantContext } from '../../common/tenant/tenant-context';
import { OrgOwnedEntity } from '../entities';

/**
 * Runtime enforcement of the tenant boundary on writes.
 *
 * The repository wrapper stamps `organizationId` for code that goes through it;
 * this catches everything that does not — a raw `manager.save()`, a cascade, a
 * service that reached for the DataSource directly. It sits below all of that,
 * so there is no way to write a row past it.
 *
 * Reads are not covered: TypeORM has no read hook. That is what the query
 * builder assertion and, ultimately, RLS are for.
 */
@Injectable()
export class OrgScopeSubscriber implements EntitySubscriberInterface {
  private readonly logger = new Logger(OrgScopeSubscriber.name);

  constructor(
    @InjectDataSource() dataSource: DataSource,
    private readonly tenant: TenantContext,
  ) {
    dataSource.subscribers.push(this);
  }

  private isOrgOwned(entity: unknown): entity is OrgOwnedEntity {
    return entity instanceof OrgOwnedEntity;
  }

  beforeInsert(event: InsertEvent<unknown>): void {
    const entity = event.entity;
    if (!this.isOrgOwned(entity)) return;

    const contextOrg = this.tenant.organizationId;

    if (!entity.organizationId) {
      if (!contextOrg) {
        throw new Error(
          `Refusing to insert ${event.metadata.name} with no organization_id: ` +
            'there is no organization in tenant context to stamp it with.',
        );
      }
      entity.organizationId = contextOrg;
      return;
    }

    // A row that names a different tenant than the request is either a bug or
    // an attempt to write across the boundary. Both must fail loudly.
    if (contextOrg && entity.organizationId !== contextOrg) {
      throw new Error(
        `Refusing to insert ${event.metadata.name} into organization ` +
          `${entity.organizationId} from a request scoped to ${contextOrg}.`,
      );
    }
  }

  beforeUpdate(event: UpdateEvent<unknown>): void {
    const entity = event.entity;
    if (!entity || !this.isOrgOwned(event.databaseEntity ?? entity)) return;

    const contextOrg = this.tenant.organizationId;
    if (!contextOrg) return;

    const existing = event.databaseEntity as OrgOwnedEntity | undefined;
    if (existing?.organizationId && existing.organizationId !== contextOrg) {
      throw new Error(
        `Refusing to update ${event.metadata.name} belonging to organization ` +
          `${existing.organizationId} from a request scoped to ${contextOrg}.`,
      );
    }

    const next = entity as Partial<OrgOwnedEntity>;
    if (next.organizationId && next.organizationId !== contextOrg) {
      throw new Error(
        `Refusing to move ${event.metadata.name} from organization ${contextOrg} ` +
          `to ${next.organizationId}. Rows cannot change tenant.`,
      );
    }
  }

  beforeRemove(event: RemoveEvent<unknown>): void {
    const entity = event.databaseEntity ?? event.entity;
    if (!this.isOrgOwned(entity)) return;

    const contextOrg = this.tenant.organizationId;
    if (!contextOrg) return;

    if (entity.organizationId !== contextOrg) {
      throw new Error(
        `Refusing to delete ${event.metadata.name} belonging to organization ` +
          `${entity.organizationId} from a request scoped to ${contextOrg}.`,
      );
    }
  }
}
