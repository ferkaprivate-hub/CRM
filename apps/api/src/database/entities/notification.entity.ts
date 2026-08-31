import { Column, Entity, Index } from 'typeorm';
import type { ActorType } from '@edu/contracts';
import { BaseEntity } from './base.entity';

/**
 * Addressed to a principal rather than an organization, because a platform
 * admin has no org — hence the `(actorType, actorId)` pair used everywhere
 * that references "who".
 */
@Entity('notifications')
@Index(['actorType', 'actorId', 'readAt'])
export class Notification extends BaseEntity {
  @Column({ type: 'varchar', length: 10 })
  actorType: ActorType;

  @Column({ type: 'uuid' })
  actorId: string;

  @Column({ type: 'varchar', length: 50 })
  type: string;

  @Column({ type: 'varchar', length: 300 })
  title: string;

  @Column({ type: 'text', nullable: true })
  body: string | null;

  /** Client-side route to open, e.g. `chat` or `students/<id>`. */
  @Column({ type: 'varchar', length: 300, nullable: true })
  link: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  readAt: Date | null;
}
