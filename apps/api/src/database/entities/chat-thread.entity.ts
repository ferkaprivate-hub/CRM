import { Column, Entity, Index } from 'typeorm';
import type { ActorType, ChatThreadStatus } from '@edu/contracts';
import { TimestampedEntity } from './base.entity';

/**
 * A support conversation, bridged to a Telegram group.
 *
 * Threads can be opened by a signed-out visitor, so the actor pair is nullable
 * and the denormalized name/org fields are kept — they are what the Telegram
 * message header shows, and they must survive even if the account is deleted.
 */
@Entity('chat_threads')
@Index(['status', 'lastMessageAt'])
export class ChatThread extends TimestampedEntity {
  @Column({ type: 'varchar', length: 10, nullable: true })
  actorType: ActorType | null;

  @Column({ type: 'uuid', nullable: true })
  actorId: string | null;

  /** Browser-generated id, so an anonymous visitor keeps one thread. */
  @Index()
  @Column({ type: 'varchar', length: 64, nullable: true })
  visitorId: string | null;

  @Column({ type: 'varchar', length: 200, nullable: true })
  visitorName: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  visitorPhone: string | null;

  @Column({ type: 'uuid', nullable: true })
  organizationId: string | null;

  @Column({ type: 'varchar', length: 200, nullable: true })
  orgName: string | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  orgType: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  userRole: string | null;

  @Column({ type: 'varchar', length: 20, default: 'open' })
  status: ChatThreadStatus;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  lastMessageAt: Date;
}
