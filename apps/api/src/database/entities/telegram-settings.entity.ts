import { Column, Entity } from 'typeorm';
import { TimestampedEntity } from './base.entity';
import { EncryptedTransformer } from '../../common/crypto/encrypted.transformer';

/**
 * Platform-wide Telegram configuration. A single row, with one bot per job:
 * `botToken` is the live-chat bot, `leadsBotToken` the leads bot (null: the
 * live-chat bot does it), `debtorsBotToken` the bot that posts centre groups'
 * debtor lists. The same token may appear in several.
 *
 * `botToken` and `webhookSecret` are AES-256-GCM encrypted at rest. In the old
 * schema they sat in plaintext in a table the anon key could read, meaning the
 * bot token was effectively published to every browser that loaded the app.
 *
 * These fields must never be serialized to a client. The admin endpoint returns
 * `{ configured, groupChatId, webhookUrl }` and nothing else, and the UI treats
 * the token as write-only.
 */
@Entity('telegram_settings')
export class TelegramSettings extends TimestampedEntity {
  @Column({ type: 'text', nullable: true, select: false, transformer: EncryptedTransformer })
  botToken: string | null;

  @Column({ type: 'text', nullable: true, select: false, transformer: EncryptedTransformer })
  leadsBotToken: string | null;

  @Column({ type: 'text', nullable: true, select: false, transformer: EncryptedTransformer })
  debtorsBotToken: string | null;

  /** The bot whose menu button opens this site as a Telegram Mini App. One per site. */
  @Column({ type: 'text', nullable: true, select: false, transformer: EncryptedTransformer })
  miniappBotToken: string | null;

  /** The bots' @names as Telegram reported them when their tokens were saved. */
  @Column({ type: 'varchar', length: 64, nullable: true })
  supportBotUsername: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  leadsBotUsername: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  debtorsBotUsername: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  miniappBotUsername: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  groupChatId: string | null;

  /** The second group, for new CRM leads. Same bot, different conversation. */
  @Column({ type: 'varchar', length: 50, nullable: true })
  leadsChatId: string | null;

  @Column({ type: 'text', nullable: true, select: false, transformer: EncryptedTransformer })
  webhookSecret: string | null;

  @Column({ type: 'varchar', length: 400, nullable: true })
  webhookUrl: string | null;
}
