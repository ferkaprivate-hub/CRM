import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import { TimestampedOrgOwnedEntity } from './base.entity';
import { User } from './user.entity';

/**
 * The one Telegram account that speaks for a course centre in the debtors bot
 * — its director's (the owner's decisions of 2026-11-27) — and the one-time
 * code that links it. One row per centre: linking again replaces the account.
 *
 * The code is stored hashed and lives 10 minutes; once used it is cleared, so
 * an old or leaked code opens nothing. `chatId` is the director's private chat
 * with the bot (Telegram's user id), unique across centres.
 */
@Entity('debtors_bot_links')
export class DebtorsBotLink extends TimestampedOrgOwnedEntity {
  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User;

  @Column({ type: 'varchar', length: 32, nullable: true })
  chatId: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  telegramUsername: string | null;

  @Column({ type: 'varchar', length: 200, nullable: true })
  telegramName: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  linkedAt: Date | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  codeHash: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  codeExpiresAt: Date | null;
}
