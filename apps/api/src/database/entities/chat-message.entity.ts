import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import type { ChatSender } from '@edu/contracts';
import { BaseEntity } from './base.entity';
import { ChatThread } from './chat-thread.entity';

@Entity('chat_messages')
@Index(['threadId', 'createdAt'])
export class ChatMessage extends BaseEntity {
  @Column({ type: 'uuid' })
  threadId: string;

  @ManyToOne(() => ChatThread, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'thread_id' })
  thread: ChatThread;

  @Column({ type: 'varchar', length: 20 })
  sender: ChatSender;

  @Column({ type: 'text' })
  text: string;

  /**
   * The Telegram message this maps to. Inbound routing looks threads up by it,
   * so a partial UNIQUE with `telegramSource` keeps the lookup unambiguous.
   * Null until Telegram acknowledges the send.
   */
  @Column({ type: 'bigint', nullable: true })
  telegramMessageId: string | null;

  /**
   * Whose numbering that id is in: the group's (`<chat id>`) in a supergroup,
   * and in a small group each bot's own (`<bot id>:<chat id>`). After live chat
   * moves to another bot or group the same number comes round again, and
   * without this a reply could reach a different school's conversation. Null on
   * a message the previous version saved while this one was being deployed.
   *
   * Not selected, because these rows go to the visitor as they are and the
   * support group is no business of theirs.
   */
  @Column({ type: 'varchar', length: 50, nullable: true, select: false })
  telegramSource?: string | null;
}
