import { Column, Entity, Index } from 'typeorm';
import type { ActorType } from '@edu/contracts';
import { TimestampedOrgOwnedEntity } from './base.entity';

/**
 * Audit trail for domain mutations.
 *
 * `organizationId` is NOT NULL here, which is the whole point: the old client
 * code never passed it, so every log row landed with a null org and the student
 * and course "Activity" tabs — which filter by org — were permanently empty.
 * Rows are now written by an interceptor that reads the id from tenant context,
 * so it cannot be forgotten at a call site.
 */
@Entity('action_logs')
@Index(['organizationId', 'entityType', 'entityId', 'createdAt'])
export class ActionLog extends TimestampedOrgOwnedEntity {
  @Column({ type: 'varchar', length: 50 })
  entityType: string;

  @Column({ type: 'uuid', nullable: true })
  entityId: string | null;

  @Column({ type: 'varchar', length: 300, nullable: true })
  entityName: string | null;

  @Column({ type: 'varchar', length: 50 })
  action: string;

  @Column({ type: 'text' })
  description: string;

  @Column({ type: 'varchar', length: 10, nullable: true })
  actorType: ActorType | null;

  @Column({ type: 'uuid', nullable: true })
  actorId: string | null;

  @Column({ type: 'jsonb', nullable: true })
  metadata: Record<string, unknown> | null;
}
