import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Attendance and lesson-based grading for private schools.
 *
 * Three new tables and one changed idea. The idea: a timetable entry is a
 * weekly *plan*, and what a school records happens on a *date*. So a
 * `lesson_sessions` row is the thing attendance and grades both belong to,
 * created the first time somebody opens that date's lesson rather than
 * generated in bulk — a term of empty rows would only be orphaned by the next
 * timetable change.
 *
 * Its two completion stamps are deliberately independent: a register finished
 * during the lesson must never wait for marks that come days later.
 *
 * `lesson_types` replaces the fixed `grades.grade_type` vocabulary. Which kinds
 * of lesson a school runs is its own business, so the list is data: six are
 * created with every school and carry a `code` the interface translates, and
 * anything a school adds itself shows exactly as typed. The curriculum chooses
 * the type, and the timetable, the session and the mark inherit it.
 *
 * Marks also widen from 2–5 to 1–5.
 *
 * Value lists are written out rather than imported from `@edu/contracts`; see
 * the note in the Constraints migration.
 */

const NEW_TABLES = ['lesson_types', 'lesson_sessions', 'attendance'];

const ORG = `"organization_id" uuid NOT NULL REFERENCES "organizations" ("id") ON DELETE CASCADE`;
const BASE = `"id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  ${ORG}`;
const UPDATED = `"updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`;

const orgKey = (table: string) => `CONSTRAINT "uq_${table}_id_org" UNIQUE ("id", "organization_id")`;

const fk = (
  table: string,
  column: string,
  parent: string,
  onDelete: 'CASCADE' | 'RESTRICT' | 'SET NULL',
) =>
  `CONSTRAINT "fk_${table}_${column}_org" FOREIGN KEY ("${column}", "organization_id")
     REFERENCES "${parent}" ("id", "organization_id")
     ON DELETE ${onDelete === 'SET NULL' ? `SET NULL ("${column}")` : onDelete}`;

/** The same key on a table that already exists, so it needs its own ALTER. */
const addLessonTypeFk = (table: string) => `
  ALTER TABLE "${table}" ADD CONSTRAINT "fk_${table}_lesson_type_id_org"
    FOREIGN KEY ("lesson_type_id", "organization_id")
    REFERENCES "lesson_types" ("id", "organization_id")
    ON DELETE SET NULL ("lesson_type_id")
`;

export class SchoolAttendance1789200000000 implements MigrationInterface {
  name = 'SchoolAttendance1789200000000';

  public async up(q: QueryRunner): Promise<void> {
    // ── Lesson types ────────────────────────────────────────────────────
    await q.query(`CREATE TABLE "lesson_types" (
      ${BASE}, ${UPDATED},
      "code" character varying(20),
      "name" character varying(100) NOT NULL,
      "sequence" smallint NOT NULL DEFAULT 0,
      "archived" boolean NOT NULL DEFAULT false,
      ${orgKey('lesson_types')},
      CONSTRAINT "ck_lesson_types_code" CHECK (
        "code" IS NULL OR "code" IN ('lesson', 'control_work', 'practical', 'laboratory', 'test', 'exam')
      )
    )`);
    await q.query(
      `CREATE UNIQUE INDEX "ux_lesson_types_name" ON "lesson_types" ("organization_id", lower("name"))`,
    );
    await q.query(
      `CREATE UNIQUE INDEX "ux_lesson_types_code" ON "lesson_types" ("organization_id", "code") WHERE "code" IS NOT NULL`,
    );

    // The English names are only a fallback: a row with a code is shown in the
    // reader's own language, so an Uzbek user never sees these.
    await q.query(`
      INSERT INTO "lesson_types" ("organization_id", "code", "name", "sequence")
      SELECT o."id", v."code", v."name", v."seq"
      FROM "organizations" o
      CROSS JOIN (VALUES
        ('lesson', 'Lesson', 1),
        ('control_work', 'Control work', 2),
        ('practical', 'Practical', 3),
        ('laboratory', 'Laboratory', 4),
        ('test', 'Test', 5),
        ('exam', 'Exam', 6)
      ) AS v("code", "name", "seq")
      WHERE o."type" = 'private_school'
    `);

    // ── The type flows curriculum → timetable → session → mark ──────────
    for (const table of ['curriculum', 'schedule_lessons', 'grades']) {
      await q.query(`ALTER TABLE "${table}" ADD "lesson_type_id" uuid`);
      await q.query(addLessonTypeFk(table));
    }

    await q.query(`
      UPDATE "curriculum" c SET "lesson_type_id" = lt."id"
      FROM "lesson_types" lt
      WHERE lt."organization_id" = c."organization_id" AND lt."code" = 'lesson'
    `);
    await q.query(`
      UPDATE "schedule_lessons" l SET "lesson_type_id" = c."lesson_type_id"
      FROM "curriculum" c, "classes" k
      WHERE k."id" = l."class_id"
        AND c."organization_id" = l."organization_id"
        AND c."academic_year_id" = l."academic_year_id"
        AND c."subject_id" = l."subject_id"
        AND c."grade_level" = k."grade_level"
    `);
    // The old three-value vocabulary maps onto three of the six new types.
    await q.query(`
      UPDATE "grades" g SET "lesson_type_id" = lt."id"
      FROM "lesson_types" lt
      WHERE lt."organization_id" = g."organization_id"
        AND lt."code" = CASE g."grade_type"
          WHEN 'current' THEN 'lesson'
          WHEN 'test' THEN 'test'
          ELSE 'exam'
        END
    `);
    await q.query(`ALTER TABLE "grades" DROP CONSTRAINT "ck_grades_grade_type"`);
    await q.query(`ALTER TABLE "grades" DROP COLUMN "grade_type"`);

    // ── Marks widen to 1–5 ──────────────────────────────────────────────
    await q.query(`ALTER TABLE "grades" DROP CONSTRAINT "ck_grades_value"`);
    await q.query(`ALTER TABLE "grades" ADD CONSTRAINT "ck_grades_value" CHECK ("value" BETWEEN 1 AND 5)`);
    await q.query(`ALTER TABLE "final_grades" DROP CONSTRAINT "ck_final_grades_value"`);
    await q.query(
      `ALTER TABLE "final_grades" ADD CONSTRAINT "ck_final_grades_value" CHECK ("value" BETWEEN 1 AND 5)`,
    );

    // ── Lesson sessions ─────────────────────────────────────────────────
    await q.query(`CREATE TABLE "lesson_sessions" (
      ${BASE}, ${UPDATED},
      "lesson_id" uuid,
      "date" date NOT NULL,
      "day_of_week" smallint NOT NULL,
      "academic_year_id" uuid NOT NULL,
      "grading_period_id" uuid,
      "class_id" uuid NOT NULL,
      "subject_id" uuid NOT NULL,
      "teacher_id" uuid,
      "time_slot_id" uuid,
      "lesson_type_id" uuid,
      "room" character varying(50),
      "topic" character varying(300),
      "homework" text,
      "notes" text,
      "status" character varying(20) NOT NULL DEFAULT 'held',
      "attendance_completed_at" TIMESTAMP WITH TIME ZONE,
      "attendance_completed_by_type" character varying(10),
      "attendance_completed_by_id" uuid,
      "grades_completed_at" TIMESTAMP WITH TIME ZONE,
      "grades_completed_by_type" character varying(10),
      "grades_completed_by_id" uuid,
      ${orgKey('lesson_sessions')},
      ${fk('lesson_sessions', 'lesson_id', 'schedule_lessons', 'SET NULL')},
      ${fk('lesson_sessions', 'academic_year_id', 'academic_years', 'RESTRICT')},
      ${fk('lesson_sessions', 'grading_period_id', 'grading_periods', 'RESTRICT')},
      ${fk('lesson_sessions', 'class_id', 'classes', 'RESTRICT')},
      ${fk('lesson_sessions', 'subject_id', 'subjects', 'RESTRICT')},
      ${fk('lesson_sessions', 'teacher_id', 'teachers', 'SET NULL')},
      ${fk('lesson_sessions', 'time_slot_id', 'schedule_time_slots', 'SET NULL')},
      ${fk('lesson_sessions', 'lesson_type_id', 'lesson_types', 'SET NULL')},
      CONSTRAINT "ck_lesson_sessions_day" CHECK ("day_of_week" BETWEEN 1 AND 7),
      CONSTRAINT "ck_lesson_sessions_status" CHECK ("status" IN ('scheduled', 'held', 'cancelled')),
      CONSTRAINT "ck_lesson_sessions_attendance_by" CHECK (
        "attendance_completed_by_type" IS NULL OR "attendance_completed_by_type" IN ('user', 'admin')
      ),
      CONSTRAINT "ck_lesson_sessions_grades_by" CHECK (
        "grades_completed_by_type" IS NULL OR "grades_completed_by_type" IN ('user', 'admin')
      )
    )`);
    // One lesson per class per slot per date, and one session per timetable
    // entry per date — the two rules the weekly timetable already has, restated
    // for a calendar day.
    await q.query(`
      CREATE UNIQUE INDEX "ux_lesson_sessions_class_slot"
        ON "lesson_sessions" ("class_id", "date", "time_slot_id")
        WHERE "time_slot_id" IS NOT NULL
    `);
    await q.query(`
      CREATE UNIQUE INDEX "ux_lesson_sessions_lesson_date"
        ON "lesson_sessions" ("lesson_id", "date")
        WHERE "lesson_id" IS NOT NULL
    `);
    await q.query(`CREATE INDEX "ix_lesson_sessions_date" ON "lesson_sessions" ("organization_id", "date")`);
    await q.query(`CREATE INDEX "ix_lesson_sessions_teacher" ON "lesson_sessions" ("teacher_id", "date")`);
    await q.query(
      `CREATE INDEX "ix_lesson_sessions_period" ON "lesson_sessions" ("class_id", "subject_id", "grading_period_id")`,
    );

    await q.query(`ALTER TABLE "grades" ADD "lesson_session_id" uuid`);
    await q.query(`
      ALTER TABLE "grades" ADD CONSTRAINT "fk_grades_lesson_session_id_org"
        FOREIGN KEY ("lesson_session_id", "organization_id")
        REFERENCES "lesson_sessions" ("id", "organization_id")
        ON DELETE SET NULL ("lesson_session_id")
    `);
    await q.query(`CREATE INDEX "ix_grades_session" ON "grades" ("lesson_session_id")`);

    // ── Attendance ──────────────────────────────────────────────────────
    await q.query(`CREATE TABLE "attendance" (
      ${BASE}, ${UPDATED},
      "lesson_session_id" uuid NOT NULL,
      "student_id" uuid NOT NULL,
      "status" character varying(20) NOT NULL,
      "reason" character varying(300),
      "recorded_by_type" character varying(10) NOT NULL,
      "recorded_by_id" uuid NOT NULL,
      ${orgKey('attendance')},
      ${fk('attendance', 'lesson_session_id', 'lesson_sessions', 'CASCADE')},
      ${fk('attendance', 'student_id', 'students', 'RESTRICT')},
      CONSTRAINT "ck_attendance_status" CHECK ("status" IN ('present', 'absent', 'late', 'excused')),
      CONSTRAINT "ck_attendance_recorded_by_type" CHECK ("recorded_by_type" IN ('user', 'admin')),
      CONSTRAINT "uq_attendance_session_student" UNIQUE ("lesson_session_id", "student_id")
    )`);
    await q.query(`CREATE INDEX "ix_attendance_student" ON "attendance" ("student_id")`);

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
    await q.query(`DROP INDEX IF EXISTS "ix_grades_session"`);
    await q.query(`ALTER TABLE "grades" DROP CONSTRAINT IF EXISTS "fk_grades_lesson_session_id_org"`);
    await q.query(`ALTER TABLE "grades" DROP COLUMN IF EXISTS "lesson_session_id"`);

    await q.query(`DROP TABLE IF EXISTS "attendance" CASCADE`);
    await q.query(`DROP TABLE IF EXISTS "lesson_sessions" CASCADE`);

    // The old vocabulary is rebuilt from the type each mark was given under;
    // anything the school added itself falls back to a current mark.
    await q.query(`ALTER TABLE "grades" ADD "grade_type" character varying(20)`);
    await q.query(`
      UPDATE "grades" g SET "grade_type" = CASE lt."code"
        WHEN 'test' THEN 'test'
        WHEN 'exam' THEN 'exam'
        ELSE 'current'
      END
      FROM "lesson_types" lt WHERE lt."id" = g."lesson_type_id"
    `);
    await q.query(`UPDATE "grades" SET "grade_type" = 'current' WHERE "grade_type" IS NULL`);
    await q.query(`ALTER TABLE "grades" ALTER COLUMN "grade_type" SET NOT NULL`);
    await q.query(
      `ALTER TABLE "grades" ADD CONSTRAINT "ck_grades_grade_type" CHECK ("grade_type" IN ('current', 'test', 'exam'))`,
    );

    // A mark of 1 cannot exist under the old CHECK; it becomes the old floor.
    await q.query(`UPDATE "grades" SET "value" = 2 WHERE "value" < 2`);
    await q.query(`UPDATE "final_grades" SET "value" = 2 WHERE "value" < 2`);
    await q.query(`ALTER TABLE "grades" DROP CONSTRAINT "ck_grades_value"`);
    await q.query(`ALTER TABLE "grades" ADD CONSTRAINT "ck_grades_value" CHECK ("value" BETWEEN 2 AND 5)`);
    await q.query(`ALTER TABLE "final_grades" DROP CONSTRAINT "ck_final_grades_value"`);
    await q.query(
      `ALTER TABLE "final_grades" ADD CONSTRAINT "ck_final_grades_value" CHECK ("value" BETWEEN 2 AND 5)`,
    );

    for (const table of ['grades', 'schedule_lessons', 'curriculum']) {
      await q.query(`ALTER TABLE "${table}" DROP CONSTRAINT IF EXISTS "fk_${table}_lesson_type_id_org"`);
      await q.query(`ALTER TABLE "${table}" DROP COLUMN IF EXISTS "lesson_type_id"`);
    }

    await q.query(`DROP TABLE IF EXISTS "lesson_types" CASCADE`);
  }
}
