import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The CRM leads group's chat id, kept next to the support group's so the owner
 * sets both from the dashboard instead of editing the server's `.env`.
 *
 * Not a secret — a chat id is useless without the bot token — so it is a plain
 * column, unlike the encrypted token beside it. `TELEGRAM_LEADS_CHAT_ID` in the
 * environment still works as the fallback when this is empty.
 */
export class TelegramLeadsChat1789700000000 implements MigrationInterface {
  name = 'TelegramLeadsChat1789700000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "telegram_settings" ADD COLUMN "leads_chat_id" character varying(50)`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "telegram_settings" DROP COLUMN IF EXISTS "leads_chat_id"`);
  }
}
