import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import type { TelegramFunction } from '@edu/contracts';
import { TimestampedEntity } from './base.entity';
import { EncryptedTransformer } from '../../common/crypto/encrypted.transformer';

/**
 * One of the platform's Telegram bots, added by the owner with its token (the
 * owner's design of 2026-12-12). What it does is `telegram_functions`.
 *
 * The token is AES-256-GCM encrypted at rest, `select: false`, and never
 * serialized to a client. `telegramId` is the bot's own numeric id — the
 * token's part before the colon, and public: webhooks are addressed by it and
 * people's links remember it, so a bot given a new token, or removed and added
 * again, is still the same bot. It is not unique in the database: two slots
 * could have held an old and a new token of one bot, and the migration, which
 * cannot ask Telegram which still works, keeps both.
 *
 * No `organization_id` and no RLS: it belongs to the platform, so `crm_app` is
 * revoked and only the admin connection reaches it.
 */
@Entity('telegram_bots')
export class TelegramBot extends TimestampedEntity {
  @Index('ix_telegram_bots_telegram_id')
  @Column({ type: 'varchar', length: 20 })
  telegramId: string;

  @Column({ type: 'text', select: false, transformer: EncryptedTransformer })
  token: string;

  /** The @name as Telegram reported it, without the @. */
  @Column({ type: 'varchar', length: 64, nullable: true })
  username: string | null;
}

/**
 * Which bot a function is on. The function is the key, so it is on for one bot
 * at most. A row with no bot is *off*; a function with no row has never been
 * decided, and live chat and leads then still use the bot from the server's
 * environment (`TELEGRAM_BOT_TOKEN`), as they always have.
 */
@Entity('telegram_functions')
export class TelegramFunctionBot {
  @PrimaryColumn({ name: 'function', type: 'varchar', length: 20 })
  fn: TelegramFunction;

  @Column({ type: 'uuid', nullable: true })
  botId: string | null;

  @ManyToOne(() => TelegramBot, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'bot_id' })
  bot?: TelegramBot | null;
}
