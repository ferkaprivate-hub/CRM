import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Attendance discipline at course centres (the owner's decisions of
 * 2026-12-12): teacher reminders, the 21:00 close, the parents' table and the
 * director's skipped list.
 *
 * - `courses.parents_chat_id` / `report_language`: the parents' Telegram chat,
 *   a separate chat from `telegram_chat_id`, and the language of the table the
 *   centre bot posts there at 21:00 (Uzbek until changed).
 * - `teacher_bot_links`: a teacher account's Telegram account in the centre bot
 *   (the debtors bot) and the one-time code that links it — 10 minutes, stored
 *   hashed, dead once used. One row per account; linking again replaces it.
 * - `attendance_notices`: what was sent, one row per reminder, parents' table
 *   and skipped list (`key`), so a restart or a late server sends once.
 * - `attendance_checks`: every lesson as it stood at its day's 21:00 close:
 *   taken on time or skipped, and when a skipped one was filled in later. The
 *   director's monthly report is read from here, so a correction never rewrites
 *   it. No foreign key to the session: deleting a schedule must not take its
 *   skips with it.
 *
 * The bot finds a teacher from a Telegram chat before any organization is
 * known, so the admin connection reads `teacher_bot_links` across organizations,
 * as it does `debtors_bot_links`.
 */

const NEW_TABLES = ['teacher_bot_links', 'attendance_notices', 'attendance_checks'];

const ORG = `"organization_id" uuid NOT NULL REFERENCES "organizations" ("id") ON DELETE CASCADE`;
const BASE = `"id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  ${ORG}`;

const orgKey = (table: string) => `CONSTRAINT "uq_${table}_id_org" UNIQUE ("id", "organization_id")`;
const fk = (table: string, column: string, parent: string, onDelete: 'CASCADE' | 'SET NULL') =>
  `CONSTRAINT "fk_${table}_${column}_org" FOREIGN KEY ("${column}", "organization_id")
     REFERENCES "${parent}" ("id", "organization_id") ON DELETE ${onDelete === 'SET NULL' ? `SET NULL ("${column}")` : onDelete}`;

export class AttendanceDiscipline1791500000000 implements MigrationInterface {
  name = 'AttendanceDiscipline1791500000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "courses" ADD COLUMN "parents_chat_id" character varying(50)`);
    await q.query(`ALTER TABLE "courses" ADD COLUMN "report_language" character varying(2) NOT NULL DEFAULT 'uz'`);
    await q.query(`ALTER TABLE "courses" ADD CONSTRAINT "ck_courses_report_language" CHECK ("report_language" IN ('uz', 'ru', 'en'))`);

    await q.query(`CREATE TABLE "teacher_bot_links" (
      ${BASE},
      "user_id" uuid NOT NULL,
      "chat_id" character varying(32),
      "telegram_username" character varying(64),
      "telegram_name" character varying(200),
      "telegram_language" character varying(2),
      "linked_at" TIMESTAMP WITH TIME ZONE,
      "code_hash" character varying(64),
      "code_expires_at" TIMESTAMP WITH TIME ZONE,
      ${orgKey('teacher_bot_links')},
      ${fk('teacher_bot_links', 'user_id', 'users', 'CASCADE')},
      CONSTRAINT "uq_teacher_bot_links_user" UNIQUE ("user_id")
    )`);
    await q.query(`CREATE INDEX "ix_teacher_bot_links_chat" ON "teacher_bot_links" ("chat_id") WHERE "chat_id" IS NOT NULL`);
    await q.query(`CREATE UNIQUE INDEX "ux_teacher_bot_links_code" ON "teacher_bot_links" ("code_hash") WHERE "code_hash" IS NOT NULL`);

    await q.query(`CREATE TABLE "attendance_notices" (
      ${BASE},
      "kind" character varying(20) NOT NULL,
      "date" date NOT NULL,
      "key" character varying(200) NOT NULL,
      ${orgKey('attendance_notices')},
      CONSTRAINT "ck_attendance_notices_kind" CHECK ("kind" IN ('lesson', 'day', 'evening', 'close', 'parents', 'director')),
      CONSTRAINT "uq_attendance_notices_key" UNIQUE ("organization_id", "key")
    )`);
    await q.query(`CREATE INDEX "ix_attendance_notices_date" ON "attendance_notices" ("organization_id", "date")`);

    await q.query(`CREATE TABLE "attendance_checks" (
      ${BASE},
      "course_id" uuid NOT NULL,
      "session_id" uuid NOT NULL,
      "original_date" date NOT NULL,
      "date" date NOT NULL,
      "start_time" time NOT NULL,
      "end_time" time NOT NULL,
      "teacher_id" uuid,
      "teacher_name" character varying(200),
      "on_time" boolean NOT NULL,
      "filled_at" TIMESTAMP WITH TIME ZONE,
      "filled_by_type" character varying(10),
      "filled_by_id" uuid,
      ${orgKey('attendance_checks')},
      ${fk('attendance_checks', 'course_id', 'courses', 'CASCADE')},
      ${fk('attendance_checks', 'teacher_id', 'teachers', 'SET NULL')},
      CONSTRAINT "uq_attendance_checks_lesson" UNIQUE ("organization_id", "session_id", "original_date"),
      CONSTRAINT "ck_attendance_checks_filled_by" CHECK (
        ("filled_at" IS NULL) = ("filled_by_type" IS NULL) AND ("filled_by_type" IS NULL) = ("filled_by_id" IS NULL)
        AND ("filled_by_type" IS NULL OR "filled_by_type" IN ('user', 'admin'))),
      CONSTRAINT "ck_attendance_checks_filled_late" CHECK ("filled_at" IS NULL OR "on_time" = false)
    )`);
    await q.query(`CREATE INDEX "ix_attendance_checks_date" ON "attendance_checks" ("organization_id", "date")`);
    await q.query(`CREATE INDEX "ix_attendance_checks_teacher" ON "attendance_checks" ("organization_id", "teacher_id")`);
    await q.query(`CREATE INDEX "ix_attendance_checks_course" ON "attendance_checks" ("course_id")`);

    // ── Tenant isolation for every new table ────────────────────────────
    for (const table of NEW_TABLES) {
      await q.query(`CREATE INDEX "ix_${table}_org" ON "${table}" ("organization_id")`);
      await q.query(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY`);
      await q.query(`
        CREATE POLICY "${table}_tenant_isolation" ON "${table}"
          FOR ALL TO crm_app
          USING ("organization_id" = current_setting('app.org_id', true)::uuid)
          WITH CHECK ("organization_id" = current_setting('app.org_id', true)::uuid)
      `);
      await q.query(`
        CREATE POLICY "${table}_admin_access" ON "${table}"
          FOR ALL TO crm_admin USING (true) WITH CHECK (true)
      `);
      await q.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON "${table}" TO crm_app, crm_admin`);
    }
  }

  public async down(q: QueryRunner): Promise<void> {
    for (const table of [...NEW_TABLES].reverse()) {
      await q.query(`DROP TABLE IF EXISTS "${table}"`);
    }
    await q.query(`ALTER TABLE "courses" DROP CONSTRAINT IF EXISTS "ck_courses_report_language"`);
    await q.query(`ALTER TABLE "courses" DROP COLUMN IF EXISTS "report_language"`);
    await q.query(`ALTER TABLE "courses" DROP COLUMN IF EXISTS "parents_chat_id"`);
  }
}
