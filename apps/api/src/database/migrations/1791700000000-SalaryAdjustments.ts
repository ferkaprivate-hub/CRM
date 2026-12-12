import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * KPI and penalties for teachers at course centres (the owner's decisions of
 * 2026-12-12, work item #19; design: board/designs/teacher-kpi-penalties.md).
 *
 * `salary_adjustments` is a ledger beside `salary_payouts`: one row per KPI or
 * penalty given by hand for a teacher's month. The month's pay is worked out
 * from it on every read (salary + KPI − penalties, never below 0) and stored
 * nowhere. Like a payout, a row is never edited or deleted: a mistake is
 * cancelled and kept, and the teacher cannot be deleted (RESTRICT).
 *
 * A penalty may name one skipped lesson: the row its day's 21:00 close wrote
 * (`attendance_checks`). `ux_salary_adjustments_check` allows one penalty that
 * is not cancelled per skipped lesson, so two people pressing at once cannot
 * give two. The lesson's date, time and group are copied onto the row: deleting
 * the group takes its checks with it, and the penalty has to keep saying what
 * it was for (`check_id` becomes null, the money does not move).
 *
 * No permission is added: seeing needs `salaries.view` and giving or cancelling
 * `salaries.pay`, which the salaries round created.
 */

const TABLE = 'salary_adjustments';
const ACTOR = `IN ('user', 'admin')`;

export class SalaryAdjustments1791700000000 implements MigrationInterface {
  name = 'SalaryAdjustments1791700000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "${TABLE}" (
      "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "organization_id" uuid NOT NULL REFERENCES "organizations" ("id") ON DELETE CASCADE,
      "teacher_id" uuid NOT NULL,
      "month" date NOT NULL,
      "kind" character varying(10) NOT NULL,
      "amount" numeric(14,2) NOT NULL,
      "reason" character varying(500) NOT NULL,
      "check_id" uuid,
      "lesson_date" date,
      "lesson_start_time" time,
      "lesson_end_time" time,
      "lesson_course_name" character varying(200),
      "given_by_type" character varying(10) NOT NULL,
      "given_by_id" uuid NOT NULL,
      "cancelled_at" TIMESTAMP WITH TIME ZONE,
      "cancelled_by_type" character varying(10),
      "cancelled_by_id" uuid,
      "cancel_reason" character varying(300),
      CONSTRAINT "uq_${TABLE}_id_org" UNIQUE ("id", "organization_id"),
      CONSTRAINT "fk_${TABLE}_teacher_id_org" FOREIGN KEY ("teacher_id", "organization_id")
        REFERENCES "teachers" ("id", "organization_id") ON DELETE RESTRICT,
      CONSTRAINT "fk_${TABLE}_check_id_org" FOREIGN KEY ("check_id", "organization_id")
        REFERENCES "attendance_checks" ("id", "organization_id") ON DELETE SET NULL ("check_id"),
      CONSTRAINT "ck_${TABLE}_month_first" CHECK (extract(day from "month") = 1),
      CONSTRAINT "ck_${TABLE}_kind" CHECK ("kind" IN ('kpi', 'penalty')),
      CONSTRAINT "ck_${TABLE}_amount" CHECK ("amount" > 0 AND "amount" = trunc("amount")),
      CONSTRAINT "ck_${TABLE}_reason" CHECK (length(btrim("reason")) > 0),
      CONSTRAINT "ck_${TABLE}_lesson" CHECK (
        ("check_id" IS NULL AND "lesson_date" IS NULL AND "lesson_start_time" IS NULL
          AND "lesson_end_time" IS NULL AND "lesson_course_name" IS NULL)
        OR ("kind" = 'penalty' AND "lesson_date" IS NOT NULL AND "lesson_start_time" IS NOT NULL
          AND "lesson_end_time" IS NOT NULL AND "lesson_course_name" IS NOT NULL
          AND extract(year from "lesson_date") = extract(year from "month")
          AND extract(month from "lesson_date") = extract(month from "month"))),
      CONSTRAINT "ck_${TABLE}_by" CHECK ("given_by_type" ${ACTOR}),
      CONSTRAINT "ck_${TABLE}_cancelled" CHECK (
        ("cancelled_at" IS NULL AND "cancelled_by_type" IS NULL AND "cancelled_by_id" IS NULL AND "cancel_reason" IS NULL)
        OR ("cancelled_at" IS NOT NULL AND "cancelled_by_type" ${ACTOR} AND "cancelled_by_id" IS NOT NULL))
    )`);
    await q.query(`CREATE UNIQUE INDEX "ux_${TABLE}_check" ON "${TABLE}" ("check_id")
      WHERE "check_id" IS NOT NULL AND "cancelled_at" IS NULL`);
    await q.query(`CREATE INDEX "ix_${TABLE}_check" ON "${TABLE}" ("check_id") WHERE "check_id" IS NOT NULL`);
    await q.query(`CREATE INDEX "ix_${TABLE}_month" ON "${TABLE}" ("organization_id", "month")`);
    await q.query(`CREATE INDEX "ix_${TABLE}_teacher" ON "${TABLE}" ("teacher_id", "month")`);

    // ── Tenant isolation ────────────────────────────────────────────────
    await q.query(`CREATE INDEX "ix_${TABLE}_org" ON "${TABLE}" ("organization_id")`);
    await q.query(`ALTER TABLE "${TABLE}" ENABLE ROW LEVEL SECURITY`);
    await q.query(`
      CREATE POLICY "${TABLE}_tenant_isolation" ON "${TABLE}"
        FOR ALL TO crm_app
        USING ("organization_id" = current_setting('app.org_id', true)::uuid)
        WITH CHECK ("organization_id" = current_setting('app.org_id', true)::uuid)
    `);
    await q.query(`
      CREATE POLICY "${TABLE}_admin_access" ON "${TABLE}"
        FOR ALL TO crm_admin USING (true) WITH CHECK (true)
    `);
    await q.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON "${TABLE}" TO crm_app, crm_admin`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE IF EXISTS "${TABLE}"`);
  }
}
