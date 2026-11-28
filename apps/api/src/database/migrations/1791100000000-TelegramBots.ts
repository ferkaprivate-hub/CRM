import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * One Telegram bot per job (the owner's decision of 2026-11-25): live chat,
 * leads and the new daily debtor lists, each with its own token in the admin
 * panel's Telegram tab. The existing `bot_token` stays the live-chat bot; leads
 * keeps using it until a token of its own is saved. Both new tokens are
 * AES-256-GCM encrypted by the application, like the first. The bots' @names
 * are kept so a group form can link to the debtors bot without asking Telegram.
 *
 * `courses.telegram_debtors_sent_on` is the day a group's debtor list was last
 * handled — sent, or nothing to send — so a restart at 10:00 neither skips the
 * day nor posts it twice.
 */
export class TelegramBots1791100000000 implements MigrationInterface {
  name = 'TelegramBots1791100000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE "telegram_settings"
        ADD COLUMN "leads_bot_token" text,
        ADD COLUMN "debtors_bot_token" text,
        ADD COLUMN "support_bot_username" varchar(64),
        ADD COLUMN "leads_bot_username" varchar(64),
        ADD COLUMN "debtors_bot_username" varchar(64)
    `);
    await q.query(`ALTER TABLE "courses" ADD COLUMN "telegram_debtors_sent_on" date`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "courses" DROP COLUMN "telegram_debtors_sent_on"`);
    await q.query(`
      ALTER TABLE "telegram_settings"
        DROP COLUMN "debtors_bot_username",
        DROP COLUMN "leads_bot_username",
        DROP COLUMN "support_bot_username",
        DROP COLUMN "debtors_bot_token",
        DROP COLUMN "leads_bot_token"
    `);
  }
}
