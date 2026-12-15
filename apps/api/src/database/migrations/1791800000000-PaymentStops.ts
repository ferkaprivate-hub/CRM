import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Students stopped in a group for an unpaid fee, at course centres (the
 * owner's decisions of 2026-12-14, work item #21; design:
 * board/designs/payment-stops.md).
 *
 * - `payment_stops`: one case, from the night a student is stopped until they
 *   pay, are allowed to continue, leave the group, or the centre turns it off.
 *   `extra_until` is the last day of the extra time. What was owed, the months
 *   and the teacher are copied onto the case while it runs and stay as they
 *   were when it ended; the group's name is copied so the task still says
 *   which group it was after the group is gone.
 * - `payment_stop_periods`: the days of a case the student was really stopped,
 *   from `stopped_on` up to but not including `resumed_on`. A case has more
 *   than one when extra time ran out. Kept after the case ends: an old lesson's
 *   register asks about its own day.
 * - `tasks.kind`: `payment` for the task a case makes. Every task there is now
 *   is `ordinary`, and one the previous version of the API makes during the
 *   release is too.
 * - `enrollments.stops_forgiven_month`: the newest month "Continue studies"
 *   forgave. Months up to it never stop the student in this enrolment again.
 * - `settings.payment_stops_*`: the switch, the first day anyone can be
 *   stopped (null until the API works it out), who is given the tasks (null =
 *   the director), and the day the centre was last gone through.
 *
 * Doubles are impossible, not only avoided: one open case per enrolment, one
 * open period per case, one case per task. Together they allow one open payment
 * task per enrolment.
 *
 * A centre's "Full access" role gets `groups.resume`; "Staff member",
 * "Teacher", custom roles and every school role are left alone. The director
 * has everything anyway. Permission strings are written out rather than
 * imported (see the Constraints migration).
 *
 * The previous version of the API keeps working on this schema: the new columns
 * have defaults or are nullable, and it never reads the new tables.
 */

const CASES = 'payment_stops';
const PERIODS = 'payment_stop_periods';
const PERMISSION = 'groups.resume';

const BASE = `"id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  "organization_id" uuid NOT NULL REFERENCES "organizations" ("id") ON DELETE CASCADE`;

/** A composite key to the parent's `(id, organization_id)`, so another tenant's row can never be named. */
const fk = (table: string, column: string, parent: string, onDelete: 'CASCADE' | 'SET NULL') =>
  `CONSTRAINT "fk_${table}_${column}_org" FOREIGN KEY ("${column}", "organization_id")
     REFERENCES "${parent}" ("id", "organization_id") ON DELETE ${onDelete}${onDelete === 'SET NULL' ? ` ("${column}")` : ''}`;

export class PaymentStops1791800000000 implements MigrationInterface {
  name = 'PaymentStops1791800000000';

  public async up(q: QueryRunner): Promise<void> {
    // Enrolments were nobody's parent until now.
    await q.query(`ALTER TABLE "enrollments" ADD CONSTRAINT "uq_enrollments_id_org" UNIQUE ("id", "organization_id")`);
    await q.query(`ALTER TABLE "enrollments" ADD COLUMN "stops_forgiven_month" date`);
    await q.query(`
      ALTER TABLE "enrollments" ADD CONSTRAINT "ck_enrollments_stops_forgiven_month_first"
        CHECK ("stops_forgiven_month" IS NULL OR extract(day from "stops_forgiven_month") = 1)
    `);

    await q.query(`ALTER TABLE "tasks" ADD COLUMN "kind" character varying(20) NOT NULL DEFAULT 'ordinary'`);
    await q.query(`ALTER TABLE "tasks" ADD CONSTRAINT "ck_tasks_kind" CHECK ("kind" IN ('ordinary', 'payment'))`);

    await q.query(`
      ALTER TABLE "settings"
        ADD COLUMN "payment_stops_enabled" boolean NOT NULL DEFAULT true,
        ADD COLUMN "payment_stops_from" date,
        ADD COLUMN "payment_stops_assignee_id" uuid,
        ADD COLUMN "payment_stops_checked_on" date,
        ADD ${fk('settings', 'payment_stops_assignee_id', 'users', 'SET NULL')}
    `);

    await q.query(`CREATE TABLE "${CASES}" (
      ${BASE},
      "enrollment_id" uuid,
      "student_id" uuid NOT NULL,
      "course_id" uuid,
      "course_name" character varying(200) NOT NULL,
      "teacher_names" character varying(200)[] NOT NULL DEFAULT '{}',
      "task_id" uuid,
      "started_on" date NOT NULL,
      "extra_until" date,
      "extra_by_id" uuid,
      "owed" numeric(14,2) NOT NULL,
      "owed_months" character varying(7)[] NOT NULL DEFAULT '{}',
      "outcome" character varying(10),
      "ended_on" date,
      CONSTRAINT "uq_${CASES}_id_org" UNIQUE ("id", "organization_id"),
      ${fk(CASES, 'enrollment_id', 'enrollments', 'SET NULL')},
      ${fk(CASES, 'student_id', 'students', 'CASCADE')},
      ${fk(CASES, 'course_id', 'courses', 'SET NULL')},
      ${fk(CASES, 'task_id', 'tasks', 'SET NULL')},
      ${fk(CASES, 'extra_by_id', 'users', 'SET NULL')},
      CONSTRAINT "ck_${CASES}_owed" CHECK ("owed" >= 0),
      CONSTRAINT "ck_${CASES}_outcome" CHECK ("outcome" IN ('paid', 'continued', 'left', 'off')),
      CONSTRAINT "ck_${CASES}_ended" CHECK (("outcome" IS NULL) = ("ended_on" IS NULL)),
      CONSTRAINT "ck_${CASES}_dates" CHECK ("ended_on" IS NULL OR "ended_on" >= "started_on")
    )`);
    await q.query(`CREATE UNIQUE INDEX "ux_${CASES}_open" ON "${CASES}" ("enrollment_id") WHERE "ended_on" IS NULL`);
    await q.query(`CREATE UNIQUE INDEX "ux_${CASES}_task" ON "${CASES}" ("task_id") WHERE "task_id" IS NOT NULL`);
    await q.query(`CREATE INDEX "ix_${CASES}_org_open" ON "${CASES}" ("organization_id") WHERE "ended_on" IS NULL`);
    await q.query(`CREATE INDEX "ix_${CASES}_enrollment" ON "${CASES}" ("enrollment_id")`);
    await q.query(`CREATE INDEX "ix_${CASES}_student" ON "${CASES}" ("student_id")`);
    await q.query(`CREATE INDEX "ix_${CASES}_course" ON "${CASES}" ("course_id")`);

    await q.query(`CREATE TABLE "${PERIODS}" (
      ${BASE},
      "stop_id" uuid NOT NULL,
      "stopped_on" date NOT NULL,
      "resumed_on" date,
      CONSTRAINT "uq_${PERIODS}_id_org" UNIQUE ("id", "organization_id"),
      ${fk(PERIODS, 'stop_id', CASES, 'CASCADE')},
      CONSTRAINT "ck_${PERIODS}_dates" CHECK ("resumed_on" IS NULL OR "resumed_on" >= "stopped_on")
    )`);
    await q.query(`CREATE UNIQUE INDEX "ux_${PERIODS}_open" ON "${PERIODS}" ("stop_id") WHERE "resumed_on" IS NULL`);
    await q.query(`CREATE INDEX "ix_${PERIODS}_stop" ON "${PERIODS}" ("stop_id", "stopped_on")`);

    // ── Tenant isolation ────────────────────────────────────────────────
    for (const table of [CASES, PERIODS]) {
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

    // ── A centre's "Full access" role gets the two buttons ──────────────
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
      [[PERMISSION]],
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`UPDATE "roles" SET "permissions" = array_remove("permissions", $1) WHERE $1 = ANY("permissions")`, [
      PERMISSION,
    ]);
    // Without the cases nothing would ever close these, and nobody wrote them.
    await q.query(`DELETE FROM "tasks" WHERE "kind" = 'payment'`);
    await q.query(`DROP TABLE IF EXISTS "${PERIODS}"`);
    await q.query(`DROP TABLE IF EXISTS "${CASES}"`);
    await q.query(`
      ALTER TABLE "settings"
        DROP COLUMN IF EXISTS "payment_stops_checked_on",
        DROP COLUMN IF EXISTS "payment_stops_assignee_id",
        DROP COLUMN IF EXISTS "payment_stops_from",
        DROP COLUMN IF EXISTS "payment_stops_enabled"
    `);
    await q.query(`ALTER TABLE "tasks" DROP COLUMN IF EXISTS "kind"`);
    await q.query(`ALTER TABLE "enrollments" DROP COLUMN IF EXISTS "stops_forgiven_month"`);
    await q.query(`ALTER TABLE "enrollments" DROP CONSTRAINT IF EXISTS "uq_enrollments_id_org"`);
  }
}
