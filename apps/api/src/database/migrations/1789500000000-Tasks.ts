import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Tasks: work a boss hands to a member of staff.
 *
 * `student_id` is nullable because most work is about somebody — "ring this
 * parent" — but plenty is not. `assignee_id` is not nullable, because an
 * unassigned task is a note and notes are not tracked here.
 *
 * There is no `overdue` column. Whether a task is late is a question about
 * today, and a stored answer is wrong by the next morning; it is derived on
 * every read. `overdue_notified_at` is the opposite kind of fact — "have we
 * already told them" — so that one is stored, and it is what stops the daily
 * sweep sending the same notification every day.
 *
 * `assignee_id` is RESTRICT: staff are disabled rather than deleted, so a
 * task can never be orphaned by somebody leaving. `created_by_id` is SET NULL
 * — the task outlives the boss who wrote it.
 *
 * Value lists are written out rather than imported from `@edu/contracts`; see
 * the note in the Constraints migration.
 */

const ORG = `"organization_id" uuid NOT NULL REFERENCES "organizations" ("id") ON DELETE CASCADE`;

export class Tasks1789500000000 implements MigrationInterface {
  name = 'Tasks1789500000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "tasks" (
      "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      ${ORG},
      "description" text NOT NULL,
      "due_date" date,
      "status" character varying(20) NOT NULL DEFAULT 'open',
      "assignee_id" uuid NOT NULL,
      "student_id" uuid,
      "created_by_id" uuid,
      "completed_at" TIMESTAMP WITH TIME ZONE,
      "overdue_notified_at" TIMESTAMP WITH TIME ZONE,
      CONSTRAINT "uq_tasks_id_org" UNIQUE ("id", "organization_id"),
      CONSTRAINT "ck_tasks_status" CHECK ("status" IN ('open', 'in_progress', 'done', 'cancelled')),
      CONSTRAINT "ck_tasks_description" CHECK (btrim("description") <> ''),
      CONSTRAINT "fk_tasks_assignee_id_org" FOREIGN KEY ("assignee_id", "organization_id")
        REFERENCES "users" ("id", "organization_id") ON DELETE RESTRICT,
      CONSTRAINT "fk_tasks_student_id_org" FOREIGN KEY ("student_id", "organization_id")
        REFERENCES "students" ("id", "organization_id") ON DELETE CASCADE,
      CONSTRAINT "fk_tasks_created_by_id_org" FOREIGN KEY ("created_by_id", "organization_id")
        REFERENCES "users" ("id", "organization_id") ON DELETE SET NULL ("created_by_id")
    )`);

    await q.query(`CREATE INDEX "ix_tasks_org" ON "tasks" ("organization_id")`);
    // "What is on my desk" and "what is on this student" are the two questions
    // every screen asks; these are the indexes that answer them.
    await q.query(`CREATE INDEX "ix_tasks_assignee" ON "tasks" ("organization_id", "assignee_id", "status")`);
    await q.query(`CREATE INDEX "ix_tasks_student" ON "tasks" ("organization_id", "student_id")`);
    // The daily sweep looks only at unfinished tasks nobody has been warned
    // about, which is a small slice of a growing table.
    await q.query(`
      CREATE INDEX "ix_tasks_overdue_sweep" ON "tasks" ("due_date")
        WHERE "overdue_notified_at" IS NULL AND "status" IN ('open', 'in_progress')
    `);

    await q.query(`ALTER TABLE "tasks" ENABLE ROW LEVEL SECURITY`);
    await q.query(`
      CREATE POLICY "tasks_tenant_isolation" ON "tasks"
        FOR ALL TO crm_app
        USING ("organization_id" = current_setting('app.org_id', true)::uuid)
        WITH CHECK ("organization_id" = current_setting('app.org_id', true)::uuid)
    `);
    // The overdue sweep runs outside any request, so it has no `app.org_id`
    // and reads as crm_admin across every organization at once.
    await q.query(`
      CREATE POLICY "tasks_admin_access" ON "tasks"
        FOR ALL TO crm_admin USING (true) WITH CHECK (true)
    `);
    await q.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON "tasks" TO crm_app, crm_admin`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE IF EXISTS "tasks" CASCADE`);
  }
}
