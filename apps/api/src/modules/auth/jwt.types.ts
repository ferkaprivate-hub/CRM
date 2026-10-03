import type { ActorType, AdminRole, Grants, OrgType, UserRole } from '@edu/contracts';

/**
 * Access token claims.
 *
 * `orgId` is null for platform admins, and the admin guard checks `actor`
 * rather than trusting a route prefix. An admin token must never implicitly
 * satisfy an org route: every tenant filter would silently degrade to
 * `organization_id IS NULL` and quietly return nothing (or worse, the wrong
 * rows) instead of failing.
 */
export interface AccessTokenPayload {
  sub: string;
  actor: ActorType;
  orgId: string | null;
  /** Must equal the principal's stored tokenVersion, or the token is dead. */
  ver: number;
}

export interface AuthenticatedPrincipal {
  id: string;
  actorType: ActorType;
  organizationId: string | null;
  tokenVersion: number;
  /** Org users only. Read from the database per request, not from the token. */
  role: UserRole | null;
  orgType: OrgType | null;
  /** Platform admins only: `owner`, or a `crm_member` who reaches the CRM alone. */
  adminRole: AdminRole | null;
  /**
   * What this account may do, read from its role on every request — so a role
   * edited this minute applies this minute. `all` for an organization's
   * director and the platform owner.
   */
  grants: Grants;
  /** The organization's one unrestricted account, who manages roles. */
  isDirector: boolean;
}
