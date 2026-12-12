import { Column, Entity } from 'typeorm';
import { TimestampedEntity } from './base.entity';
import { EncryptedTransformer } from '../../common/crypto/encrypted.transformer';

/**
 * Platform-wide Telegram settings, a single row: the groups live chat and
 * leads post to, and the secret Telegram sends back with every update. The
 * bots themselves are `telegram_bots`, and which one does what is
 * `telegram_functions`.
 *
 * `webhookSecret` is AES-256-GCM encrypted at rest, like the bots' tokens, and
 * must never be serialized to a client.
 *
 * The `legacy*` fields are the four per-job slots this table held until
 * 2026-12-12. The migration copied them out and left them in place, because it
 * runs while the previous version is still serving and that version reads
 * them. Nothing uses them now except removing a bot, which clears its copies.
 * A later migration drops them.
 */
@Entity('telegram_settings')
export class TelegramSettings extends TimestampedEntity {
  /** The live chat's group, whichever bot does it. */
  @Column({ type: 'varchar', length: 50, nullable: true })
  groupChatId: string | null;

  /** The second group, for new CRM leads. */
  @Column({ type: 'varchar', length: 50, nullable: true })
  leadsChatId: string | null;

  @Column({ type: 'text', nullable: true, select: false, transformer: EncryptedTransformer })
  webhookSecret: string | null;

  @Column({ type: 'varchar', length: 400, nullable: true })
  webhookUrl: string | null;

  @Column({ name: 'bot_token', type: 'text', nullable: true, select: false, transformer: EncryptedTransformer })
  legacySupportToken: string | null;

  @Column({ name: 'leads_bot_token', type: 'text', nullable: true, select: false, transformer: EncryptedTransformer })
  legacyLeadsToken: string | null;

  @Column({ name: 'debtors_bot_token', type: 'text', nullable: true, select: false, transformer: EncryptedTransformer })
  legacyDebtorsToken: string | null;

  @Column({ name: 'miniapp_bot_token', type: 'text', nullable: true, select: false, transformer: EncryptedTransformer })
  legacyMiniappToken: string | null;

  @Column({ name: 'support_bot_username', type: 'varchar', length: 64, nullable: true, select: false })
  legacySupportUsername: string | null;

  @Column({ name: 'leads_bot_username', type: 'varchar', length: 64, nullable: true, select: false })
  legacyLeadsUsername: string | null;

  @Column({ name: 'debtors_bot_username', type: 'varchar', length: 64, nullable: true, select: false })
  legacyDebtorsUsername: string | null;

  @Column({ name: 'miniapp_bot_username', type: 'varchar', length: 64, nullable: true, select: false })
  legacyMiniappUsername: string | null;
}
