import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Teacher salaries at course centres (the owner's decisions of 2026-12-08;
 * design: board/designs/teacher-salaries.md).
 *
 * - `salary_tariffs`: a centre's named tariffs, each of one type that never
 *   changes. Archived, not deleted, once only past months name it.
 * - `salary_tariff_rates`: a tariff's amount from a month on.
 * - `teacher_salary_terms`: a teacher's tariff from a month on (null = none).
 *   Both are dated by month, so a change never rewrites a month before it.
 * - `salary_payouts`: money handed over for a month. Never deleted — a wrong
 *   one is cancelled and kept — and apart from Expenses.
 * - `teacher_work_periods`: when a teacher worked, for pro-rating a monthly
 *   salary. Leaving ends a row and coming back opens one, so an earlier month
 *   keeps its days.
 *
 * Existing teachers get one work period from the day their record was made
 * (ended, at a guess, on its last change if they are inactive — no month
 * before this one can carry a tariff, so the guess cannot move any pay) and no
 * tariff: every one of them shows "No tariff set" until someone picks one.
 *
 * A centre's "Full access" role gets `salaries.view`, `salaries.pay` and
 * `salaries.tariffs`; "Staff member", "Teacher", custom roles and every school
 * role are left alone. The director has everything anyway. Permission strings
 * are written out rather than imported (see the Constraints migration).
 */

const NEW_TABLES = ['salary_tariffs', 'salary_tariff_rates', 'teacher_salary_terms', 'salary_payouts', 'teacher_work_periods'];
const SALARY_PERMISSIONS = ['salaries.view', 'salaries.pay', 'salaries.tariffs'];

const ORG = `"organization_id" uuid NOT NULL REFERENCES "organizations" ("id") ON DELETE CASCADE`;
const BASE = `"id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  ${ORG}`;

const orgKey = (table: string) => `CONSTRAINT "uq_${table}_id_org" UNIQUE ("id", "organization_id")`;
const fk = (table: string, column: string, parent: string, onDelete: 'CASCADE' | 'RESTRICT') =>
  `CONSTRAINT "fk_${table}_${column}_org" FOREIGN KEY ("${column}", "organization_id")
     REFERENCES "${parent}" ("id", "organization_id") ON DELETE ${onDelete}`;
const firstOfMonth = (table: string, column: string) =>
  `CONSTRAINT "ck_${table}_${column}_first" CHECK (extract(day from "${column}") = 1)`;
const ACTOR = `IN ('user', 'admin')`;

export class TeacherSalaries1791300000000 implements MigrationInterface {
  name = 'TeacherSalaries1791300000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "salary_tariffs" (
      ${BASE},
      "type" character varying(20) NOT NULL,
      "name" character varying(100) NOT NULL,
      "archived_at" TIMESTAMP WITH TIME ZONE,
      ${orgKey('salary_tariffs')},
      CONSTRAINT "ck_salary_tariffs_type" CHECK ("type" IN ('per_lesson', 'per_student', 'monthly')),
      CONSTRAINT "ck_salary_tariffs_name" CHECK (length(btrim("name")) > 0)
    )`);
    await q.query(`
      CREATE UNIQUE INDEX "ux_salary_tariffs_name" ON "salary_tariffs" ("organization_id", "type", lower("name"))
        WHERE "archived_at" IS NULL
    `);

    await q.query(`CREATE TABLE "salary_tariff_rates" (
      ${BASE},
      "tariff_id" uuid NOT NULL,
      "from_month" date NOT NULL,
      "amount" numeric(14,2) NOT NULL,
      ${orgKey('salary_tariff_rates')},
      ${fk('salary_tariff_rates', 'tariff_id', 'salary_tariffs', 'CASCADE')},
      ${firstOfMonth('salary_tariff_rates', 'from_month')},
      CONSTRAINT "ck_salary_tariff_rates_amount" CHECK ("amount" > 0),
      CONSTRAINT "uq_salary_tariff_rates_month" UNIQUE ("tariff_id", "from_month")
    )`);

    await q.query(`CREATE TABLE "teacher_salary_terms" (
      ${BASE},
      "teacher_id" uuid NOT NULL,
      "from_month" date NOT NULL,
      "tariff_id" uuid,
      "set_by_type" character varying(10) NOT NULL,
      "set_by_id" uuid NOT NULL,
      ${orgKey('teacher_salary_terms')},
      ${fk('teacher_salary_terms', 'teacher_id', 'teachers', 'CASCADE')},
      ${fk('teacher_salary_terms', 'tariff_id', 'salary_tariffs', 'RESTRICT')},
      ${firstOfMonth('teacher_salary_terms', 'from_month')},
      CONSTRAINT "ck_teacher_salary_terms_by" CHECK ("set_by_type" ${ACTOR}),
      CONSTRAINT "uq_teacher_salary_terms_month" UNIQUE ("teacher_id", "from_month")
    )`);
    await q.query(`CREATE INDEX "ix_teacher_salary_terms_tariff" ON "teacher_salary_terms" ("organization_id", "tariff_id")`);

    await q.query(`CREATE TABLE "salary_payouts" (
      ${BASE},
      "teacher_id" uuid NOT NULL,
      "month" date NOT NULL,
      "amount" numeric(14,2) NOT NULL,
      "paid_on" date NOT NULL,
      "payment_method" character varying(30),
      "notes" character varying(500),
      "recorded_by_type" character varying(10) NOT NULL,
      "recorded_by_id" uuid NOT NULL,
      "cancelled_at" TIMESTAMP WITH TIME ZONE,
      "cancelled_by_type" character varying(10),
      "cancelled_by_id" uuid,
      "cancel_reason" character varying(300),
      ${orgKey('salary_payouts')},
      ${fk('salary_payouts', 'teacher_id', 'teachers', 'RESTRICT')},
      ${firstOfMonth('salary_payouts', 'month')},
      CONSTRAINT "ck_salary_payouts_amount" CHECK ("amount" > 0),
      CONSTRAINT "ck_salary_payouts_by" CHECK ("recorded_by_type" ${ACTOR}),
      CONSTRAINT "ck_salary_payouts_cancelled" CHECK (
        ("cancelled_at" IS NULL AND "cancelled_by_type" IS NULL AND "cancelled_by_id" IS NULL AND "cancel_reason" IS NULL)
        OR ("cancelled_at" IS NOT NULL AND "cancelled_by_type" ${ACTOR} AND "cancelled_by_id" IS NOT NULL)
      )
    )`);
    await q.query(`CREATE INDEX "ix_salary_payouts_month" ON "salary_payouts" ("organization_id", "month")`);
    await q.query(`CREATE INDEX "ix_salary_payouts_teacher" ON "salary_payouts" ("teacher_id", "month")`);

    await q.query(`CREATE TABLE "teacher_work_periods" (
      ${BASE},
      "teacher_id" uuid NOT NULL,
      "started_on" date NOT NULL,
      "ended_on" date,
      ${orgKey('teacher_work_periods')},
      ${fk('teacher_work_periods', 'teacher_id', 'teachers', 'CASCADE')},
      CONSTRAINT "ck_teacher_work_periods_dates" CHECK ("ended_on" IS NULL OR "ended_on" >= "started_on")
    )`);
    await q.query(`CREATE UNIQUE INDEX "ux_teacher_work_periods_open" ON "teacher_work_periods" ("teacher_id") WHERE "ended_on" IS NULL`);
    await q.query(`CREATE INDEX "ix_teacher_work_periods_teacher" ON "teacher_work_periods" ("teacher_id", "started_on")`);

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

    // ── Existing teachers: one work period, no tariff ───────────────────
    const zone = (process.env.APP_TIMEZONE ?? 'Asia/Tashkent').replace(/'/g, '');
    await q.query(`
      INSERT INTO "teacher_work_periods" ("organization_id", "teacher_id", "started_on", "ended_on")
      SELECT t."organization_id", t."id",
             (t."created_at" AT TIME ZONE '${zone}')::date,
             CASE WHEN t."status" = 'active' THEN NULL
                  ELSE greatest((t."created_at" AT TIME ZONE '${zone}')::date, (t."updated_at" AT TIME ZONE '${zone}')::date)
             END
        FROM "teachers" t
    `);

    // ── A centre's "Full access" role gets the three ────────────────────
    await q.query(
      `
      UPDATE "roles" r
         SET "permissions" = (
               SELECT array_agg(DISTINCT p ORDER BY p) FROM unnest(r."permissions" || $1::text[]) AS p
             )
        FROM "organizations" o
       WHERE o."id" = r."organization_id"
         AND o."type" = 'course_center'
         AND r."code" = 'full_access'
    `,
      [SALARY_PERMISSIONS],
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    for (const p of SALARY_PERMISSIONS) {
      await q.query(`UPDATE "roles" SET "permissions" = array_remove("permissions", $1)`, [p]);
    }
    for (const table of [...NEW_TABLES].reverse()) {
      await q.query(`DROP TABLE IF EXISTS "${table}"`);
    }
  }
}
