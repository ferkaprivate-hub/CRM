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
   * so a partial UNIQUE (added in the constraints migration) keeps the lookup
   * unambiguous. Null until Telegram acknowledges the send.
   */
  @Column({ type: 'bigint', nullable: true })
  telegramMessageId: string | null;
}
