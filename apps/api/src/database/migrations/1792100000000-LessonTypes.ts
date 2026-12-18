import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The type of a lesson at course centres, chosen while taking attendance (the
 * owner's request of 2026-12-18, work item #27; board/designs/lesson-types.md).
 *
 *  - `course_lesson_types`: the centre's list. A table of its own rather than
 *    the schools' `lesson_types`, whose two unique indexes keep the name and the
 *    code of a hidden type taken (a school's rule), while a centre's deleted
 *    name is free again; a school's list also makes its six types whenever it
 *    finds that table empty. `name` is null until Dars or Imtihon is renamed,
 *    and the check on `archived_at` is what keeps Dars from ever being deleted.
 *  - `course_lessons.lesson_type_id`: null is the default, so nothing is filled
 *    in for lessons saved before. A type is archived, never removed, except with
 *    its whole organization, and then both go in one statement (NO ACTION).
 *
 * No rows are inserted. A centre gets its two types when its list is first
 * needed (`LessonTypesService`), which also covers one that the previous version
 * creates while this is being deployed.
 *
 * A new table and a nullable column, so the previous version runs on this
 * schema: it saves attendance and leaves the type alone.
 */

const TYPES = 'course_lesson_types';

export class LessonTypes1792100000000 implements MigrationInterface {
  name = 'LessonTypes1792100000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "${TYPES}" (
      "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "organization_id" uuid NOT NULL REFERENCES "organizations" ("id") ON DELETE CASCADE,
      "code" character varying(20),
      "name" character varying(100),
      "archived_at" TIMESTAMP WITH TIME ZONE,
      CONSTRAINT "uq_${TYPES}_id_org" UNIQUE ("id", "organization_id"),
      CONSTRAINT "ck_${TYPES}_code" CHECK ("code" IS NULL OR "code" IN ('lesson', 'exam')),
      CONSTRAINT "ck_${TYPES}_name" CHECK (
        CASE WHEN "name" IS NULL THEN "code" IS NOT NULL ELSE length(btrim("name")) > 0 END
      ),
      CONSTRAINT "ck_${TYPES}_default" CHECK ("archived_at" IS NULL OR "code" IS DISTINCT FROM 'lesson')
    )`);
    await q.query(`CREATE UNIQUE INDEX "ux_${TYPES}_code" ON "${TYPES}" ("organization_id", "code")
      WHERE "code" IS NOT NULL`);
    await q.query(`CREATE UNIQUE INDEX "ux_${TYPES}_name" ON "${TYPES}" ("organization_id", lower("name"))
      WHERE "archived_at" IS NULL`);

    await q.query(`ALTER TABLE "course_lessons" ADD "lesson_type_id" uuid`);
    await q.query(`ALTER TABLE "course_lessons" ADD CONSTRAINT "fk_course_lessons_lesson_type_id_org"
      FOREIGN KEY ("lesson_type_id", "organization_id") REFERENCES "${TYPES}" ("id", "organization_id") ON DELETE NO ACTION`);
    await q.query(`CREATE INDEX "ix_course_lessons_lesson_type" ON "course_lessons" ("lesson_type_id")
      WHERE "lesson_type_id" IS NOT NULL`);

    // ── Tenant isolation ────────────────────────────────────────────────
    await q.query(`ALTER TABLE "${TYPES}" ENABLE ROW LEVEL SECURITY`);
    await q.query(`
      CREATE POLICY "${TYPES}_tenant_isolation" ON "${TYPES}"
        FOR ALL TO crm_app
        USING ("organization_id" = current_setting('app.org_id', true)::uuid)
        WITH CHECK ("organization_id" = current_setting('app.org_id', true)::uuid)
    `);
    await q.query(`
      CREATE POLICY "${TYPES}_admin_access" ON "${TYPES}"
        FOR ALL TO crm_admin USING (true) WITH CHECK (true)
    `);
    await q.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON "${TYPES}" TO crm_app, crm_admin`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP INDEX IF EXISTS "ix_course_lessons_lesson_type"`);
    await q.query(`ALTER TABLE "course_lessons" DROP COLUMN IF EXISTS "lesson_type_id"`);
    await q.query(`DROP TABLE IF EXISTS "${TYPES}"`);
  }
}
