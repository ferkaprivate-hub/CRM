import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Grading students while taking attendance at course centres (the owner's
 * request of 2026-12-18, work item #26; design: board/designs/lesson-grading.md).
 *
 *  - `grading_categories`: the centre's list in Settings, a name and the most
 *    points. Deleting one archives it. `ux_grading_categories_name` keeps two
 *    live ones from sharing a name; the service compares names first, because
 *    `lower()` leaves Cyrillic letters alone in a database with the C locale.
 *  - `course_lesson_categories`: a category put on one lesson, with its name,
 *    type and most points copied, so editing or deleting the category later
 *    does not change a lesson already graded. Its category is referenced with
 *    NO ACTION: a category is archived, never removed, except with its whole
 *    organization, and then both go in one statement.
 *  - `course_lesson_grades`: one student's grade in one of them. They go with
 *    the lesson (so with its group) and with the student, as attendance does.
 *
 * Only new tables, so the previous version runs on this schema while it
 * deploys: it saves attendance without knowing of grades, and a student it
 * marks absent meanwhile keeps a row that is never shown.
 *
 * No permission is added. Settings' own `settings.update` changes the list, and
 * whoever may take attendance reads it.
 */

const CATEGORIES = 'grading_categories';
const LESSON_CATEGORIES = 'course_lesson_categories';
const GRADES = 'course_lesson_grades';
const TABLES = [CATEGORIES, LESSON_CATEGORIES, GRADES];

const BASE = `"id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  "organization_id" uuid NOT NULL REFERENCES "organizations" ("id") ON DELETE CASCADE`;

const orgKey = (table: string) => `CONSTRAINT "uq_${table}_id_org" UNIQUE ("id", "organization_id")`;

const fk = (table: string, column: string, parent: string, onDelete: 'CASCADE' | 'NO ACTION') =>
  `CONSTRAINT "fk_${table}_${column}_org" FOREIGN KEY ("${column}", "organization_id")
     REFERENCES "${parent}" ("id", "organization_id") ON DELETE ${onDelete}`;

export class LessonGrading1792000000000 implements MigrationInterface {
  name = 'LessonGrading1792000000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "${CATEGORIES}" (
      ${BASE},
      "name" character varying(100) NOT NULL,
      "max_points" integer NOT NULL,
      "archived_at" TIMESTAMP WITH TIME ZONE,
      ${orgKey(CATEGORIES)},
      CONSTRAINT "ck_${CATEGORIES}_name" CHECK (length(btrim("name")) > 0),
      CONSTRAINT "ck_${CATEGORIES}_max_points" CHECK ("max_points" BETWEEN 1 AND 1000)
    )`);
    await q.query(`CREATE UNIQUE INDEX "ux_${CATEGORIES}_name" ON "${CATEGORIES}" ("organization_id", lower("name"))
      WHERE "archived_at" IS NULL`);

    await q.query(`CREATE TABLE "${LESSON_CATEGORIES}" (
      ${BASE},
      "lesson_id" uuid NOT NULL,
      "category_id" uuid NOT NULL,
      "name" character varying(100) NOT NULL,
      "type" character varying(10) NOT NULL,
      "max_points" integer NOT NULL,
      "position" integer NOT NULL,
      ${orgKey(LESSON_CATEGORIES)},
      ${fk(LESSON_CATEGORIES, 'lesson_id', 'course_lessons', 'CASCADE')},
      ${fk(LESSON_CATEGORIES, 'category_id', CATEGORIES, 'NO ACTION')},
      CONSTRAINT "ck_${LESSON_CATEGORIES}_type" CHECK ("type" IN ('points', 'percent')),
      CONSTRAINT "ck_${LESSON_CATEGORIES}_max_points" CHECK ("max_points" BETWEEN 1 AND 1000),
      CONSTRAINT "uq_${LESSON_CATEGORIES}_category" UNIQUE ("lesson_id", "category_id")
    )`);
    await q.query(`CREATE INDEX "ix_${LESSON_CATEGORIES}_category" ON "${LESSON_CATEGORIES}" ("category_id")`);

    await q.query(`CREATE TABLE "${GRADES}" (
      ${BASE},
      "lesson_category_id" uuid NOT NULL,
      "student_id" uuid NOT NULL,
      "value" integer NOT NULL,
      ${orgKey(GRADES)},
      ${fk(GRADES, 'lesson_category_id', LESSON_CATEGORIES, 'CASCADE')},
      ${fk(GRADES, 'student_id', 'students', 'CASCADE')},
      CONSTRAINT "ck_${GRADES}_value" CHECK ("value" BETWEEN 0 AND 1000),
      CONSTRAINT "uq_${GRADES}_student" UNIQUE ("lesson_category_id", "student_id")
    )`);
    await q.query(`CREATE INDEX "ix_${GRADES}_student" ON "${GRADES}" ("student_id")`);

    // ── Tenant isolation for every new table ────────────────────────────
    for (const table of TABLES) {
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
    for (const table of [...TABLES].reverse()) await q.query(`DROP TABLE IF EXISTS "${table}"`);
  }
}
