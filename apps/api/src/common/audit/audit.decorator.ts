import { SetMetadata } from '@nestjs/common';

export const AUDIT_LOG_KEY = 'auditLog';

export interface AuditLogOptions<T = unknown> {
  entityType: string;
  action: string;
  /**
   * Builds the entry from whatever the handler returned. `description` is the
   * English sentence; `metadata` holds the values it was built from (amount,
   * month…) so the client can render the same entry in the reader's language.
   *
   * `action` replaces the one above where one request can do different things
   * (a switch turned on or off). Null writes no entry: nothing changed.
   */
  describe: (result: T) => {
    action?: string;
    entityId: string | null;
    entityName: string | null;
    description: string;
    metadata?: Record<string, unknown>;
  } | null;
}

/**
 * Records a domain mutation in `action_logs`.
 *
 * Replaces ~25 hand-written `logAction()` calls. Those all omitted
 * `organization_id` — nothing in a call site forced it — so every row landed
 * with a null org and the student and course Activity tabs, which filter by
 * org, were permanently empty. The interceptor takes it from tenant context, so
 * it cannot be left out.
 */
export const AuditLog = <T>(options: AuditLogOptions<T>) => SetMetadata(AUDIT_LOG_KEY, options);
