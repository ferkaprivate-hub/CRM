import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * A course centre's director takes charge of the debtors bot (the owner's
 * decisions of 2026-11-27):
 *
 *  - `settings.debtors_time` / `debtors_auto`: one daily time for the whole
 *    centre's lists, and a switch to stop the automatic ones. Every centre
 *    keeps today's behaviour — 10:00, on — until its director changes it.
 *  - `debtors_bot_links`: the one Telegram account that speaks for a centre,
 *    and the one-time code (10 minutes, stored hashed) that links it. One row
 *    per centre; linking again replaces the account.
 *
 * The bot finds a centre from a Telegram chat before any organization is
 * known, so the admin connection reads the table across organizations, as the
 * overdue sweep does for tasks.
 */
const ORG = `"organization_id" uuid NOT NULL REFERENCES "organizations" ("id") ON DELETE CASCADE`;

export class DebtorsBotDirector1791200000000 implements MigrationInterface {
  name = 'DebtorsBotDirector1791200000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "settings" ADD COLUMN "debtors_time" character varying(5) NOT NULL DEFAULT '10:00'`);
    await q.query(`ALTER TABLE "settings" ADD COLUMN "debtors_auto" boolean NOT NULL DEFAULT true`);
    await q.query(
      `ALTER TABLE "settings" ADD CONSTRAINT "ck_settings_debtors_time" CHECK ("debtors_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')`,
    );

    await q.query(`CREATE TABLE "debtors_bot_links" (
      "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      ${ORG},
      "user_id" uuid NOT NULL,
      "chat_id" character varying(32),
      "telegram_username" character varying(64),
      "telegram_name" character varying(200),
      "linked_at" TIMESTAMP WITH TIME ZONE,
      "code_hash" character varying(64),
      "code_expires_at" TIMESTAMP WITH TIME ZONE,
      CONSTRAINT "uq_debtors_bot_links_org" UNIQUE ("organization_id"),
      CONSTRAINT "uq_debtors_bot_links_id_org" UNIQUE ("id", "organization_id"),
      CONSTRAINT "fk_debtors_bot_links_user_id_org" FOREIGN KEY ("user_id", "organization_id")
        REFERENCES "users" ("id", "organization_id") ON DELETE CASCADE
    )`);
    // A Telegram account speaks for one centre, and a code finds its row.
    await q.query(`CREATE UNIQUE INDEX "ux_debtors_bot_links_chat" ON "debtors_bot_links" ("chat_id") WHERE "chat_id" IS NOT NULL`);
    await q.query(`CREATE UNIQUE INDEX "ux_debtors_bot_links_code" ON "debtors_bot_links" ("code_hash") WHERE "code_hash" IS NOT NULL`);

    await q.query(`ALTER TABLE "debtors_bot_links" ENABLE ROW LEVEL SECURITY`);
    await q.query(`
      CREATE POLICY "debtors_bot_links_tenant_isolation" ON "debtors_bot_links"
        FOR ALL TO crm_app
        USING ("organization_id" = current_setting('app.org_id', true)::uuid)
        WITH CHECK ("organization_id" = current_setting('app.org_id', true)::uuid)
    `);
    await q.query(`
      CREATE POLICY "debtors_bot_links_admin_access" ON "debtors_bot_links"
        FOR ALL TO crm_admin USING (true) WITH CHECK (true)
    `);
    await q.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON "debtors_bot_links" TO crm_app, crm_admin`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE IF EXISTS "debtors_bot_links" CASCADE`);
    await q.query(`ALTER TABLE "settings" DROP CONSTRAINT IF EXISTS "ck_settings_debtors_time"`);
    await q.query(`ALTER TABLE "settings" DROP COLUMN IF EXISTS "debtors_auto"`);
    await q.query(`ALTER TABLE "settings" DROP COLUMN IF EXISTS "debtors_time"`);
  }
}
