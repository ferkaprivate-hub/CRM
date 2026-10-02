import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Private-school academic records: academic years and grading periods, subjects,
 * classes and class membership history, curriculum and teacher assignments, the
 * timetable, grades, final grades, Tabel documents and student exits — plus
 * teacher sign-ins, student numbers and the school's working days.
 *
 * Every new table gets the same four guarantees as the rest of the schema:
 * a composite `(id, organization_id)` key its children reference (so rows can
 * never be stitched across tenants), CHECKs for closed value sets, row-level
 * security, and grants for both API roles.
 *
 * Academic history is protected by the schema itself: memberships, grades,
 * Tabels and exits reference students with ON DELETE RESTRICT, so a student
 * who has any of them cannot be hard-deleted — only removed from the school.
 *
 * Value lists are written out rather than imported from `@edu/contracts`; see
 * the note in the Constraints migration.
 */

const NEW_TABLES = [
  'academic_years',
  'grading_periods',
  'schedule_time_slots',
  'subjects',
  'classes',
  'student_class_history',
  'student_exits',
  'curriculum',
  'class_subject_assignments',
  'schedule_lessons',
  'grades',
  'final_grades',
  'transcripts',
];

const ORG = `"organization_id" uuid NOT NULL REFERENCES "organizations" ("id") ON DELETE CASCADE`;
const BASE = `"id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  ${ORG}`;
const UPDATED = `"updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`;

/** Composite key a child references so it cannot point into another tenant. */
const orgKey = (table: string) =>
  `CONSTRAINT "uq_${table}_id_org" UNIQUE ("id", "organization_id")`;

const fk = (
  table: string,
  column: string,
  parent: string,
  onDelete: 'CASCADE' | 'RESTRICT' | 'SET NULL',
) =>
  `CONSTRAINT "fk_${table}_${column}_org" FOREIGN KEY ("${column}", "organization_id")
     REFERENCES "${parent}" ("id", "organization_id")
     ON DELETE ${onDelete === 'SET NULL' ? `SET NULL ("${column}")` : onDelete}`;

export class School1789100000000 implements MigrationInterface {
  name = 'School1789100000000';

  public async up(q: QueryRunner): Promise<void> {
    // ── Existing tables ─────────────────────────────────────────────────
    // Teachers and users become composite parents: a teacher's sign-in must be
    // a user of the same school.
    await q.query(`ALTER TABLE "users" ADD CONSTRAINT "uq_users_id_org" UNIQUE ("id", "organization_id")`);

    await q.query(`ALTER TABLE "users" DROP CONSTRAINT "ck_users_role"`);
    await q.query(
      `ALTER TABLE "users" ADD CONSTRAINT "ck_users_role" CHECK ("role" IS NULL OR "role" IN ('admin', 'member', 'teacher'))`,
    );

    await q.query(`ALTER TABLE "students" DROP CONSTRAINT "ck_students_status"`);
    await q.query(
      `ALTER TABLE "students" ADD CONSTRAINT "ck_students_status" CHECK ("status" IS NULL OR "status" IN ('active', 'inactive', 'graduated', 'transferred'))`,
    );

    // Student numbers: existing students are numbered in the order they were
    // created, per organization, before the column becomes NOT NULL.
    await q.query(`ALTER TABLE "students" ADD "student_number" integer`);
    await q.query(`
      UPDATE "students" s SET "student_number" = n.rn
      FROM (
        SELECT "id", row_number() OVER (PARTITION BY "organization_id" ORDER BY "created_at", "id") AS rn
        FROM "students"
      ) n
      WHERE n."id" = s."id"
    `);
    await q.query(`ALTER TABLE "students" ALTER COLUMN "student_number" SET NOT NULL`);
    await q.query(
      `ALTER TABLE "students" ADD CONSTRAINT "uq_students_number" UNIQUE ("organization_id", "student_number")`,
    );
    await q.query(`ALTER TABLE "students" ADD "photo_url" character varying(500)`);

    await q.query(`ALTER TABLE "teachers" ADD "user_id" uuid`);
    await q.query(`
      ALTER TABLE "teachers" ADD CONSTRAINT "fk_teachers_user_id_org"
        FOREIGN KEY ("user_id", "organization_id") REFERENCES "users" ("id", "organization_id")
        ON DELETE SET NULL ("user_id")
    `);
    await q.query(`CREATE UNIQUE INDEX "ux_teachers_user" ON "teachers" ("user_id") WHERE "user_id" IS NOT NULL`);

    await q.query(
      `ALTER TABLE "settings" ADD "working_days" smallint array NOT NULL DEFAULT '{1,2,3,4,5,6}'::smallint[]`,
    );
    await q.query(`
      ALTER TABLE "settings" ADD CONSTRAINT "ck_settings_working_days"
        CHECK ("working_days" <@ ARRAY[1,2,3,4,5,6,7]::smallint[])
    `);

    // ── Academic years & grading periods ────────────────────────────────
    await q.query(`CREATE TABLE "academic_years" (
      ${BASE}, ${UPDATED},
      "name" character varying(50) NOT NULL,
      "start_date" date NOT NULL,
      "end_date" date NOT NULL,
      "period_type" character varying(20) NOT NULL,
      "status" character varying(20) NOT NULL DEFAULT 'planned',
      ${orgKey('academic_years')},
      CONSTRAINT "ck_academic_years_period_type" CHECK ("period_type" IN ('quarter', 'semester')),
      CONSTRAINT "ck_academic_years_status" CHECK ("status" IN ('planned', 'active', 'closed')),
      CONSTRAINT "ck_academic_years_dates" CHECK ("start_date" < "end_date")
    )`);
    await q.query(`CREATE UNIQUE INDEX "ux_academic_years_name" ON "academic_years" ("organization_id", lower("name"))`);

    await q.query(`CREATE TABLE "grading_periods" (
      ${BASE}, ${UPDATED},
      "academic_year_id" uuid NOT NULL,
      "name" character varying(10) NOT NULL,
      "sequence" smallint NOT NULL,
      "start_date" date NOT NULL,
      "end_date" date NOT NULL,
      "locked" boolean NOT NULL DEFAULT false,
      "locked_at" TIMESTAMP WITH TIME ZONE,
      ${orgKey('grading_periods')},
      ${fk('grading_periods', 'academic_year_id', 'academic_years', 'CASCADE')},
      CONSTRAINT "uq_grading_periods_sequence" UNIQUE ("academic_year_id", "sequence"),
      CONSTRAINT "ck_grading_periods_dates" CHECK ("start_date" <= "end_date")
    )`);

    // ── School configuration ────────────────────────────────────────────
    await q.query(`CREATE TABLE "schedule_time_slots" (
      ${BASE}, ${UPDATED},
      "lesson_number" smallint NOT NULL,
      "start_time" time NOT NULL,
      "end_time" time NOT NULL,
      ${orgKey('schedule_time_slots')},
      CONSTRAINT "uq_schedule_time_slots_number" UNIQUE ("organization_id", "lesson_number"),
      CONSTRAINT "ck_schedule_time_slots_order" CHECK ("start_time" < "end_time"),
      CONSTRAINT "ck_schedule_time_slots_number" CHECK ("lesson_number" BETWEEN 1 AND 20)
    )`);

    await q.query(`CREATE TABLE "subjects" (
      ${BASE}, ${UPDATED},
      "name" character varying(100) NOT NULL,
      "archived" boolean NOT NULL DEFAULT false,
      ${orgKey('subjects')}
    )`);
    await q.query(`CREATE UNIQUE INDEX "ux_subjects_name" ON "subjects" ("organization_id", lower("name"))`);

    // ── Classes & membership ────────────────────────────────────────────
    await q.query(`CREATE TABLE "classes" (
      ${BASE}, ${UPDATED},
      "academic_year_id" uuid NOT NULL,
      "grade_level" smallint NOT NULL,
      "section" character varying(10) NOT NULL,
      "class_teacher_id" uuid,
      ${orgKey('classes')},
      ${fk('classes', 'academic_year_id', 'academic_years', 'RESTRICT')},
      ${fk('classes', 'class_teacher_id', 'teachers', 'SET NULL')},
      CONSTRAINT "ck_classes_grade_level" CHECK ("grade_level" BETWEEN 1 AND 12)
    )`);
    await q.query(
      `CREATE UNIQUE INDEX "ux_classes_name" ON "classes" ("academic_year_id", "grade_level", upper("section"))`,
    );

    await q.query(`CREATE TABLE "student_class_history" (
      ${BASE}, ${UPDATED},
      "student_id" uuid NOT NULL,
      "class_id" uuid NOT NULL,
      "academic_year_id" uuid NOT NULL,
      "start_date" date NOT NULL,
      "end_date" date,
      "end_reason" character varying(20),
      ${orgKey('student_class_history')},
      ${fk('student_class_history', 'student_id', 'students', 'RESTRICT')},
      ${fk('student_class_history', 'class_id', 'classes', 'RESTRICT')},
      ${fk('student_class_history', 'academic_year_id', 'academic_years', 'RESTRICT')},
      CONSTRAINT "ck_student_class_history_end_reason" CHECK ("end_reason" IS NULL OR "end_reason" IN ('transfer', 'removed', 'year_end')),
      CONSTRAINT "ck_student_class_history_dates" CHECK ("end_date" IS NULL OR "end_date" >= "start_date")
    )`);
    // One open membership per student per academic year.
    await q.query(`
      CREATE UNIQUE INDEX "ux_student_class_history_open"
        ON "student_class_history" ("student_id", "academic_year_id")
        WHERE "end_date" IS NULL
    `);
    await q.query(`CREATE INDEX "ix_student_class_history_class" ON "student_class_history" ("class_id")`);

    await q.query(`CREATE TABLE "student_exits" (
      ${BASE},
      "student_id" uuid NOT NULL,
      "exit_date" date NOT NULL,
      "reason" text,
      "destination_school" character varying(200),
      ${orgKey('student_exits')},
      ${fk('student_exits', 'student_id', 'students', 'RESTRICT')}
    )`);

    // ── Curriculum & assignments ────────────────────────────────────────
    await q.query(`CREATE TABLE "curriculum" (
      ${BASE}, ${UPDATED},
      "academic_year_id" uuid NOT NULL,
      "grade_level" smallint NOT NULL,
      "subject_id" uuid NOT NULL,
      "weekly_hours" smallint NOT NULL,
      "archived" boolean NOT NULL DEFAULT false,
      ${orgKey('curriculum')},
      ${fk('curriculum', 'academic_year_id', 'academic_years', 'RESTRICT')},
      ${fk('curriculum', 'subject_id', 'subjects', 'RESTRICT')},
      CONSTRAINT "uq_curriculum_subject" UNIQUE ("academic_year_id", "grade_level", "subject_id"),
      CONSTRAINT "ck_curriculum_grade_level" CHECK ("grade_level" BETWEEN 1 AND 12),
      CONSTRAINT "ck_curriculum_weekly_hours" CHECK ("weekly_hours" BETWEEN 1 AND 40)
    )`);

    await q.query(`CREATE TABLE "class_subject_assignments" (
      ${BASE}, ${UPDATED},
      "class_id" uuid NOT NULL,
      "subject_id" uuid NOT NULL,
      "teacher_id" uuid,
      ${orgKey('class_subject_assignments')},
      ${fk('class_subject_assignments', 'class_id', 'classes', 'CASCADE')},
      ${fk('class_subject_assignments', 'subject_id', 'subjects', 'RESTRICT')},
      ${fk('class_subject_assignments', 'teacher_id', 'teachers', 'SET NULL')},
      CONSTRAINT "uq_class_subject_assignments" UNIQUE ("class_id", "subject_id")
    )`);
    await q.query(`CREATE INDEX "ix_class_subject_assignments_teacher" ON "class_subject_assignments" ("teacher_id")`);

    // ── Timetable ───────────────────────────────────────────────────────
    await q.query(`CREATE TABLE "schedule_lessons" (
      ${BASE}, ${UPDATED},
      "academic_year_id" uuid NOT NULL,
      "class_id" uuid NOT NULL,
      "subject_id" uuid NOT NULL,
      "teacher_id" uuid,
      "time_slot_id" uuid NOT NULL,
      "day_of_week" smallint NOT NULL,
      "room" character varying(50),
      ${orgKey('schedule_lessons')},
      ${fk('schedule_lessons', 'academic_year_id', 'academic_years', 'RESTRICT')},
      ${fk('schedule_lessons', 'class_id', 'classes', 'CASCADE')},
      ${fk('schedule_lessons', 'subject_id', 'subjects', 'RESTRICT')},
      ${fk('schedule_lessons', 'teacher_id', 'teachers', 'SET NULL')},
      ${fk('schedule_lessons', 'time_slot_id', 'schedule_time_slots', 'RESTRICT')},
      CONSTRAINT "ck_schedule_lessons_day" CHECK ("day_of_week" BETWEEN 1 AND 7)
    )`);
    // The two timetable conflicts, made impossible rather than merely checked.
    await q.query(`
      CREATE UNIQUE INDEX "ux_schedule_lessons_class_slot"
        ON "schedule_lessons" ("class_id", "day_of_week", "time_slot_id")
    `);
    await q.query(`
      CREATE UNIQUE INDEX "ux_schedule_lessons_teacher_slot"
        ON "schedule_lessons" ("academic_year_id", "teacher_id", "day_of_week", "time_slot_id")
        WHERE "teacher_id" IS NOT NULL
    `);

    // ── Grades ──────────────────────────────────────────────────────────
    await q.query(`CREATE TABLE "grades" (
      ${BASE}, ${UPDATED},
      "student_id" uuid NOT NULL,
      "subject_id" uuid NOT NULL,
      "class_id" uuid NOT NULL,
      "academic_year_id" uuid NOT NULL,
      "grading_period_id" uuid NOT NULL,
      "teacher_id" uuid,
      "value" smallint NOT NULL,
      "grade_type" character varying(20) NOT NULL,
      "grade_date" date NOT NULL,
      "comment" text,
      "entered_by_type" character varying(10) NOT NULL,
      "entered_by_id" uuid NOT NULL,
      "voided_at" TIMESTAMP WITH TIME ZONE,
      ${orgKey('grades')},
      ${fk('grades', 'student_id', 'students', 'RESTRICT')},
      ${fk('grades', 'subject_id', 'subjects', 'RESTRICT')},
      ${fk('grades', 'class_id', 'classes', 'RESTRICT')},
      ${fk('grades', 'academic_year_id', 'academic_years', 'RESTRICT')},
      ${fk('grades', 'grading_period_id', 'grading_periods', 'RESTRICT')},
      ${fk('grades', 'teacher_id', 'teachers', 'SET NULL')},
      CONSTRAINT "ck_grades_value" CHECK ("value" BETWEEN 2 AND 5),
      CONSTRAINT "ck_grades_grade_type" CHECK ("grade_type" IN ('current', 'test', 'exam')),
      CONSTRAINT "ck_grades_entered_by_type" CHECK ("entered_by_type" IN ('user', 'admin'))
    )`);
    await q.query(`CREATE INDEX "ix_grades_journal" ON "grades" ("class_id", "subject_id", "grading_period_id")`);
    await q.query(`CREATE INDEX "ix_grades_student" ON "grades" ("student_id", "academic_year_id")`);

    await q.query(`CREATE TABLE "final_grades" (
      ${BASE}, ${UPDATED},
      "student_id" uuid NOT NULL,
      "subject_id" uuid NOT NULL,
      "class_id" uuid NOT NULL,
      "academic_year_id" uuid NOT NULL,
      "grading_period_id" uuid,
      "value" smallint NOT NULL,
      "confirmed_by_type" character varying(10) NOT NULL,
      "confirmed_by_id" uuid NOT NULL,
      ${orgKey('final_grades')},
      ${fk('final_grades', 'student_id', 'students', 'RESTRICT')},
      ${fk('final_grades', 'subject_id', 'subjects', 'RESTRICT')},
      ${fk('final_grades', 'class_id', 'classes', 'RESTRICT')},
      ${fk('final_grades', 'academic_year_id', 'academic_years', 'RESTRICT')},
      ${fk('final_grades', 'grading_period_id', 'grading_periods', 'RESTRICT')},
      CONSTRAINT "ck_final_grades_value" CHECK ("value" BETWEEN 2 AND 5),
      CONSTRAINT "ck_final_grades_confirmed_by_type" CHECK ("confirmed_by_type" IN ('user', 'admin'))
    )`);
    // One period grade per student × subject × period, and one year grade
    // (period NULL) — NULLS NOT DISTINCT makes the NULL case unique too.
    await q.query(`
      CREATE UNIQUE INDEX "ux_final_grades"
        ON "final_grades" ("student_id", "subject_id", "academic_year_id", "grading_period_id")
        NULLS NOT DISTINCT
    `);

    // ── Tabel documents ─────────────────────────────────────────────────
    await q.query(`CREATE TABLE "transcripts" (
      ${BASE},
      "student_id" uuid NOT NULL,
      "academic_year_id" uuid NOT NULL,
      "grading_period_id" uuid,
      "document_number" character varying(30) NOT NULL,
      "snapshot" jsonb NOT NULL,
      "generated_by_type" character varying(10) NOT NULL,
      "generated_by_id" uuid NOT NULL,
      ${orgKey('transcripts')},
      ${fk('transcripts', 'student_id', 'students', 'RESTRICT')},
      ${fk('transcripts', 'academic_year_id', 'academic_years', 'RESTRICT')},
      ${fk('transcripts', 'grading_period_id', 'grading_periods', 'RESTRICT')},
      CONSTRAINT "uq_transcripts_number" UNIQUE ("organization_id", "document_number")
    )`);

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
      await q.query(`DROP TABLE IF EXISTS "${table}" CASCADE`);
    }

    await q.query(`ALTER TABLE "settings" DROP CONSTRAINT IF EXISTS "ck_settings_working_days"`);
    await q.query(`ALTER TABLE "settings" DROP COLUMN IF EXISTS "working_days"`);

    await q.query(`DROP INDEX IF EXISTS "ux_teachers_user"`);
    await q.query(`ALTER TABLE "teachers" DROP CONSTRAINT IF EXISTS "fk_teachers_user_id_org"`);
    await q.query(`ALTER TABLE "teachers" DROP COLUMN IF EXISTS "user_id"`);

    await q.query(`ALTER TABLE "students" DROP COLUMN IF EXISTS "photo_url"`);
    await q.query(`ALTER TABLE "students" DROP CONSTRAINT IF EXISTS "uq_students_number"`);
    await q.query(`ALTER TABLE "students" DROP COLUMN IF EXISTS "student_number"`);

    // A transferred student would violate the old CHECK; they go back to inactive.
    await q.query(`UPDATE "students" SET "status" = 'inactive' WHERE "status" = 'transferred'`);
    await q.query(`ALTER TABLE "students" DROP CONSTRAINT "ck_students_status"`);
    await q.query(
      `ALTER TABLE "students" ADD CONSTRAINT "ck_students_status" CHECK ("status" IS NULL OR "status" IN ('active', 'inactive', 'graduated'))`,
    );

    // Teacher sign-ins cannot exist under the old role set; disable them first.
    await q.query(`UPDATE "users" SET "role" = 'member', "status" = 'disabled' WHERE "role" = 'teacher'`);
    await q.query(`ALTER TABLE "users" DROP CONSTRAINT "ck_users_role"`);
    await q.query(
      `ALTER TABLE "users" ADD CONSTRAINT "ck_users_role" CHECK ("role" IS NULL OR "role" IN ('admin', 'member'))`,
    );
    await q.query(`ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "uq_users_id_org"`);
  }
}
