import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The Telegram Mini App bot (the owner's decisions of 2026-12-10): a fourth
 * slot on the admin dashboard's Telegram tab, whose menu button opens the site
 * inside Telegram. Test and production each get a bot of their own, so the
 * token sits in each site's own `telegram_settings` row, AES-256-GCM encrypted
 * by the application like the other three, with the bot's @name beside it.
 */
export class TelegramMiniApp1791400000000 implements MigrationInterface {
  name = 'TelegramMiniApp1791400000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE "telegram_settings"
        ADD COLUMN "miniapp_bot_token" text,
        ADD COLUMN "miniapp_bot_username" varchar(64)
    `);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE "telegram_settings"
        DROP COLUMN "miniapp_bot_username",
        DROP COLUMN "miniapp_bot_token"
    `);
  }
}
