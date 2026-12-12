import type { MigrationInterface, QueryRunner } from 'typeorm';
import { decryptValue } from '../../common/crypto/encrypted.transformer';

/**
 * Telegram bots become records, and what they do becomes switches (the owner's
 * design of 2026-12-12): `telegram_bots` holds each bot once, with its token,
 * and `telegram_functions` says which bot a function is on. Attendance, until
 * now part of the debtors bot, is a function of its own.
 *
 * Nothing changes for a live site: every saved token is carried over, the same
 * token in several slots becomes one bot with those functions on, leads with no
 * token of its own goes on the live-chat bot it was borrowing, and attendance
 * on the bot that did debtors. A slot with no token gets no row, and live chat
 * and leads then still use `TELEGRAM_BOT_TOKEN`. No call is made to Telegram, so
 * webhooks and menu buttons stay exactly as they are.
 *
 * Equal tokens cannot be matched in SQL: each was encrypted with its own random
 * IV, so one token in two slots is two different values. They are decrypted
 * here, in memory, only to be compared, with the application's own
 * `ENCRYPTION_KEY` (the migrate stage runs in the API image with the server's
 * `.env`); what is written is the stored, encrypted value itself, and Postgres
 * copies it from column to column: the migration command prints each query with
 * its parameters into the deploy's log, where not even an encrypted token
 * belongs. With the wrong key or none, the migration fails and rolls back, and
 * the version running carries on. A site with no token needs no key.
 *
 * The old slot columns of `telegram_settings` stay, unread: the migration runs
 * before the new containers start, and the previous version still reads them.
 * A later migration drops them.
 *
 * `bot_ids` on the directors' and teachers' links says which bots that Telegram
 * account has started — a bot cannot write to anybody else. Every link made so
 * far was made with the debtors bot.
 *
 * `telegram_source` says whose numbering a live-chat message's Telegram id is
 * in. Until now that id alone had to be unique, which held only as long as live
 * chat never left one bot and one group: in the next, the same numbers come
 * round again.
 */

type Slot = 'support' | 'leads' | 'debtors' | 'miniapp';

const SLOTS: { slot: Slot; token: string; username: string }[] = [
  { slot: 'support', token: 'bot_token', username: 'support_bot_username' },
  { slot: 'leads', token: 'leads_bot_token', username: 'leads_bot_username' },
  { slot: 'debtors', token: 'debtors_bot_token', username: 'debtors_bot_username' },
  { slot: 'miniapp', token: 'miniapp_bot_token', username: 'miniapp_bot_username' },
];

function readToken(slot: Slot, stored: string): string {
  try {
    return decryptValue(stored);
  } catch (error) {
    throw new Error(`The ${slot} bot's saved token could not be decrypted; is ENCRYPTION_KEY the API's own? ${(error as Error).message}`);
  }
}

export class TelegramBotFunctions1791600000000 implements MigrationInterface {
  name = 'TelegramBotFunctions1791600000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "telegram_bots" (
      "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "telegram_id" character varying(20) NOT NULL,
      "token" text NOT NULL,
      "username" character varying(64)
    )`);
    await q.query(`CREATE INDEX "ix_telegram_bots_telegram_id" ON "telegram_bots" ("telegram_id")`);
    await q.query(`CREATE TABLE "telegram_functions" (
      "function" character varying(20) NOT NULL PRIMARY KEY,
      "bot_id" uuid REFERENCES "telegram_bots" ("id") ON DELETE SET NULL,
      CONSTRAINT "ck_telegram_functions_function"
        CHECK ("function" IN ('support', 'leads', 'debtors', 'attendance', 'miniapp'))
    )`);
    // The platform's own, like the sales CRM: no tenant ever reads them.
    await q.query(`REVOKE ALL ON "telegram_bots", "telegram_functions" FROM crm_app`);
    await q.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON "telegram_bots", "telegram_functions" TO crm_admin`);

    await q.query(`ALTER TABLE "debtors_bot_links" ADD COLUMN "bot_ids" character varying(20)[] NOT NULL DEFAULT '{}'`);
    await q.query(`ALTER TABLE "teacher_bot_links" ADD COLUMN "bot_ids" character varying(20)[] NOT NULL DEFAULT '{}'`);

    // ── The saved tokens, one bot per token ─────────────────────────────
    // The oldest row is the one the application reads.
    const [row]: (Record<string, string | null> | undefined)[] = await q.query(
      `SELECT "id", "bot_token", "support_bot_username", "leads_bot_token", "leads_bot_username",
              "debtors_bot_token", "debtors_bot_username", "miniapp_bot_token", "miniapp_bot_username"
         FROM "telegram_settings" ORDER BY "created_at" ASC LIMIT 1`,
    );
    const bots = new Map<string, { id: string; telegramId: string }>();
    const botOf: Partial<Record<Slot, { id: string; telegramId: string }>> = {};
    for (const { slot, token, username } of SLOTS) {
      const stored = row?.[token];
      if (!stored) continue;
      const name = row?.[username] ?? null;
      const plain = readToken(slot, stored);
      let bot = bots.get(plain);
      if (!bot) {
        const telegramId = plain.split(':')[0].slice(0, 20);
        const [{ id }]: { id: string }[] = await q.query(
          `INSERT INTO "telegram_bots" ("telegram_id", "token", "username")
           SELECT $1, "${token}", "${username}" FROM "telegram_settings" WHERE "id" = $2 RETURNING "id"`,
          [telegramId, row?.id],
        );
        bot = { id, telegramId };
        bots.set(plain, bot);
      } else if (name) {
        // A slot saved before names were kept has none; another may know it.
        await q.query(`UPDATE "telegram_bots" SET "username" = COALESCE("username", $1) WHERE "id" = $2`, [name, bot.id]);
      }
      botOf[slot] = bot;
    }

    const functions = {
      support: botOf.support,
      leads: botOf.leads ?? botOf.support,
      debtors: botOf.debtors,
      attendance: botOf.debtors,
      miniapp: botOf.miniapp,
    };
    for (const [fn, bot] of Object.entries(functions)) {
      if (bot) await q.query(`INSERT INTO "telegram_functions" ("function", "bot_id") VALUES ($1, $2)`, [fn, bot.id]);
    }
    if (botOf.debtors) {
      const started = [botOf.debtors.telegramId];
      await q.query(`UPDATE "debtors_bot_links" SET "bot_ids" = ARRAY[$1]::varchar(20)[] WHERE "chat_id" IS NOT NULL`, started);
      await q.query(`UPDATE "teacher_bot_links" SET "bot_ids" = ARRAY[$1]::varchar(20)[] WHERE "chat_id" IS NOT NULL`, started);
    }

    // ── Live chat's message ids, each in its own group's numbering ───────
    await q.query(`ALTER TABLE "chat_messages" ADD COLUMN "telegram_source" character varying(50)`);
    const [chat]: ({ group: string | null } | undefined)[] = await q.query(
      `SELECT "group_chat_id" AS "group" FROM "telegram_settings" ORDER BY "created_at" ASC LIMIT 1`,
    );
    const group = chat?.group || process.env.TELEGRAM_GROUP_CHAT_ID?.trim();
    const supportBot = botOf.support?.telegramId ?? /^\s*(\d{1,20}):/.exec(process.env.TELEGRAM_BOT_TOKEN ?? '')?.[1];
    if (group && supportBot) {
      const source = Number(group) <= -1_000_000_000_000 ? group : `${supportBot}:${group}`;
      await q.query(`UPDATE "chat_messages" SET "telegram_source" = $1 WHERE "telegram_message_id" IS NOT NULL`, [source.slice(0, 50)]);
    }
    await q.query(`DROP INDEX "ux_chat_messages_telegram_id"`);
    await q.query(`CREATE UNIQUE INDEX "ux_chat_messages_telegram_id" ON "chat_messages" ("telegram_message_id", "telegram_source")
      WHERE "telegram_message_id" IS NOT NULL`);

    // Bots an earlier revert had no slot for come back, switched off.
    const [{ spare }]: { spare: string | null }[] = await q.query(`SELECT to_regclass('public.telegram_bots_spare')::text AS spare`);
    if (spare) {
      await q.query(`INSERT INTO "telegram_bots" ("created_at", "telegram_id", "token", "username")
        SELECT s."created_at", s."telegram_id", s."token", s."username" FROM "telegram_bots_spare" s
         WHERE NOT EXISTS (SELECT 1 FROM "telegram_bots" b WHERE b."telegram_id" = s."telegram_id")`);
      await q.query(`DROP TABLE "telegram_bots_spare"`);
    }
  }

  /**
   * Back to the slots, as the bots stand now. A function that was switched off
   * becomes an empty slot, which for live chat and leads means the server's own
   * `TELEGRAM_BOT_TOKEN` again, if it has one. A bot no slot can hold (nothing
   * on, or attendance alone) is kept in `telegram_bots_spare`, so a revert
   * loses no token.
   */
  public async down(q: QueryRunner): Promise<void> {
    const on: { fn: string; id: string }[] = await q.query(
      `SELECT f."function" AS fn, b."id" FROM "telegram_functions" f JOIN "telegram_bots" b ON b."id" = f."bot_id"`,
    );
    const of = (slot: Slot) => on.find((f) => f.fn === slot);
    const support = of('support');
    const leads = of('leads');
    const debtors = of('debtors');
    const miniapp = of('miniapp');
    // Leads on the live-chat bot: an empty slot, which borrows it, as before.
    const ownLeads = leads && leads.id !== support?.id ? leads : undefined;

    const [{ rows }]: { rows: number }[] = await q.query(`SELECT count(*)::int AS rows FROM "telegram_settings"`);
    if (rows === 0 && on.length > 0) await q.query(`INSERT INTO "telegram_settings" DEFAULT VALUES`);
    // Copied by Postgres, for the same reason as in `up`.
    const bots: Record<Slot, { id: string } | undefined> = { support, leads: ownLeads, debtors, miniapp };
    for (const { slot, token, username } of SLOTS) {
      await q.query(
        `UPDATE "telegram_settings"
            SET "${token}" = (SELECT "token" FROM "telegram_bots" WHERE "id" = $1),
                "${username}" = (SELECT "username" FROM "telegram_bots" WHERE "id" = $1)
          WHERE "id" = (SELECT "id" FROM "telegram_settings" ORDER BY "created_at" ASC LIMIT 1)`,
        [bots[slot]?.id ?? null],
      );
    }

    const placed = [support, ownLeads, debtors, miniapp].flatMap((b) => (b ? [b.id] : []));
    const [{ left }]: { left: number }[] = await q.query(
      `SELECT count(*)::int AS left FROM "telegram_bots" WHERE "id" <> ALL($1::uuid[])`,
      [placed],
    );
    if (left > 0) {
      await q.query(`CREATE TABLE "telegram_bots_spare" (LIKE "telegram_bots")`);
      await q.query(`REVOKE ALL ON "telegram_bots_spare" FROM crm_app`);
      await q.query(`INSERT INTO "telegram_bots_spare" SELECT * FROM "telegram_bots" WHERE "id" <> ALL($1::uuid[])`, [placed]);
    }

    // One numbering again: of two messages with the same number the newer keeps
    // it, and a reply to the older one no longer finds its conversation.
    await q.query(`UPDATE "chat_messages" m SET "telegram_message_id" = NULL
      WHERE "telegram_message_id" IS NOT NULL AND EXISTS (
        SELECT 1 FROM "chat_messages" n WHERE n."telegram_message_id" = m."telegram_message_id"
           AND (n."created_at", n."id") > (m."created_at", m."id"))`);
    await q.query(`DROP INDEX "ux_chat_messages_telegram_id"`);
    await q.query(`CREATE UNIQUE INDEX "ux_chat_messages_telegram_id" ON "chat_messages" ("telegram_message_id")
      WHERE "telegram_message_id" IS NOT NULL`);
    await q.query(`ALTER TABLE "chat_messages" DROP COLUMN "telegram_source"`);

    await q.query(`ALTER TABLE "teacher_bot_links" DROP COLUMN "bot_ids"`);
    await q.query(`ALTER TABLE "debtors_bot_links" DROP COLUMN "bot_ids"`);
    await q.query(`DROP TABLE "telegram_functions"`);
    await q.query(`DROP TABLE "telegram_bots"`);
  }
}
