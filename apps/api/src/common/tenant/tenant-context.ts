import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { ActorType, OrgType, UserRole } from '@edu/contracts';

/**
 * Per-request ambient state: which tenant this work belongs to, who is doing
 * it, and the transaction it runs in.
 *
 * Deliberately `AsyncLocalStorage` rather than a `Scope.REQUEST` provider.
 * A request-scoped provider forces every service that injects it — and every
 * service that injects *those* — to be instantiated per request, which poisons
 * the whole subtree and makes those services unusable from places that have no
 * request at all: the socket gateway, cron jobs, and the TypeORM entity
 * subscriber that needs this context most. ALS gives the same ambient value
 * inside ordinary singletons.
 */
export interface TenantStore {
  /** Null for platform admins, who deliberately belong to no organization. */
  organizationId: string | null;
  actorType: ActorType | null;
  actorId: string | null;
  /** The org user's role; null for platform admins and unauthenticated work. */
  role: UserRole | null;
  orgType: OrgType | null;
  /** Correlates every log line and error body for one request. */
  requestId: string;
  /**
   * The transactional EntityManager for this request, if one is open. Every
   * tenant-scoped read and write must go through it — that is the manager whose
   * connection had `app.org_id` set, so it is the only one the RLS policies
   * will admit.
   */
  manager?: EntityManager;
  /** Audit rows staged by the interceptor, flushed just before COMMIT. */
  auditBuffer: AuditEntry[];
}

export interface AuditEntry {
  entityType: string;
  entityId: string | null;
  entityName: string | null;
  action: string;
  description: string;
  metadata?: Record<string, unknown> | null;
}

const storage = new AsyncLocalStorage<TenantStore>();

@Injectable()
export class TenantContext {
  /** Run `fn` with the given ambient tenant state. */
  run<T>(store: TenantStore, fn: () => T): T {
    return storage.run(store, fn);
  }

  /** The active store, or undefined outside any request. */
  get store(): TenantStore | undefined {
    return storage.getStore();
  }

  /**
   * The active organization id, or throw.
   *
   * Throwing rather than returning null is the point: a tenant-scoped query
   * that runs with no organization in context is a bug, and the alternative —
   * `WHERE organization_id IS NULL` — silently returns the wrong rows instead
   * of failing.
   */
  requireOrganizationId(): string {
    const id = storage.getStore()?.organizationId;
    if (!id) {
      throw new Error(
        'No organization in tenant context. A tenant-scoped operation ran ' +
          'outside a request, or on a platform-admin request that has no organization.',
      );
    }
    return id;
  }

  get organizationId(): string | null {
    return storage.getStore()?.organizationId ?? null;
  }

  /**
   * Bind the request to an organization and actor.
   *
   * Called by the JWT guard, which runs after the context middleware and before
   * the transaction interceptor — the interceptor reads this to decide what
   * `app.org_id` to set, so anything that assigns it later is too late.
   */
  setPrincipal(principal: {
    organizationId: string | null;
    actorType: ActorType | null;
    actorId: string | null;
    role?: UserRole | null;
    orgType?: OrgType | null;
  }): void {
    const s = storage.getStore();
    if (!s) return;
    s.organizationId = principal.organizationId;
    s.actorType = principal.actorType;
    s.actorId = principal.actorId;
    s.role = principal.role ?? null;
    s.orgType = principal.orgType ?? null;
  }

  get role(): UserRole | null {
    return storage.getStore()?.role ?? null;
  }

  get orgType(): OrgType | null {
    return storage.getStore()?.orgType ?? null;
  }

  get actor(): { type: ActorType; id: string } | null {
    const s = storage.getStore();
    return s?.actorType && s.actorId ? { type: s.actorType, id: s.actorId } : null;
  }

  get requestId(): string | null {
    return storage.getStore()?.requestId ?? null;
  }

  get manager(): EntityManager | undefined {
    return storage.getStore()?.manager;
  }

  setManager(manager: EntityManager | undefined): void {
    const s = storage.getStore();
    if (s) s.manager = manager;
  }

  /** Stage an audit row to be written inside the request's transaction. */
  pushAudit(entry: AuditEntry): void {
    storage.getStore()?.auditBuffer.push(entry);
  }

  takeAudits(): AuditEntry[] {
    const s = storage.getStore();
    if (!s) return [];
    const out = s.auditBuffer.slice();
    s.auditBuffer.length = 0;
    return out;
  }
}

/** Build an empty store. Exported so tests and the gateway can create one. */
export function createTenantStore(init: Partial<TenantStore> & { requestId: string }): TenantStore {
  return {
    organizationId: null,
    actorType: null,
    actorId: null,
    role: null,
    orgType: null,
    manager: undefined,
    auditBuffer: [],
    ...init,
  };
}
