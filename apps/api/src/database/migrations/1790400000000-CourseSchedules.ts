import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Schedules, dated lessons and attendance for groups, and sign-ins for the
 * teachers of course centres.
 *
 * A group's week used to be one flat list of slots. It is now one or more
 * schedules, each a teacher, a date range and those same slots, so
 * `course_sessions` stays and gains the schedule it belongs to. Every group
 * that has slots gets one schedule holding them, running from the group's own
 * start. Clashes already in the data are left alone: only new changes are
 * checked, and refusing an upgrade over last year's overlap would help nobody.
 *
 * `created_at` on those schedules is this migration's moment. A lesson dated
 * before its schedule existed could not have had attendance taken, so it is
 * not reported as missed — otherwise every old group would open on a calendar
 * of red squares.
 *
 * `course_lessons` rows appear only once something happens to a lesson; see the
 * entity. Attendance references students with CASCADE, unlike the school's
 * RESTRICT: a course centre can delete a student today, along with their
 * enrollments and payments, and this must not take that away.
 *
 * `enrollments.ended_on` is new because "who was in the group on that date" has
 * to be answered for past dates. Existing withdrawals take their last update as
 * the date, the closest thing on record.
 *
 * **Nobody loses access.** Roles that can edit groups get both new permissions.
 * Every course centre gets a Teacher role, which schools already have, and
 * teachers can mark attendance for their own groups.
 *
 * Permission lists are written out rather than imported from `@edu/contracts`;
 * see the note in the Constraints migration.
 */

const NEW_TABLES = ['course_schedules', 'course_lessons', 'course_attendance'];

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

const CENTRE_TEACHER = ['myLessons.view', 'myLessons.attendance'];

export class CourseSchedules1790400000000 implements MigrationInterface {
  name = 'CourseSchedules1790400000000';

  public async up(q: QueryRunner): Promise<void> {
    // ── Schedules ───────────────────────────────────────────────────────
    // `start_date - 1` is the shape of a schedule replaced on its very first
    // day: it ran for no days at all, and is kept for the lessons moved out of
    // it, which stay where they were put.
    await q.query(`CREATE TABLE "course_schedules" (
      ${BASE}, ${UPDATED},
      "course_id" uuid NOT NULL,
      "teacher_id" uuid,
      "start_date" date NOT NULL,
      "end_date" date,
      "color" smallint NOT NULL DEFAULT 0,
      ${orgKey('course_schedules')},
      ${fk('course_schedules', 'course_id', 'courses', 'CASCADE')},
      ${fk('course_schedules', 'teacher_id', 'teachers', 'SET NULL')},
      CONSTRAINT "ck_course_schedules_dates" CHECK ("end_date" IS NULL OR "end_date" >= "start_date" - 1)
    )`);
    await q.query(`CREATE INDEX "ix_course_schedules_course" ON "course_schedules" ("course_id")`);
    await q.query(`CREATE INDEX "ix_course_schedules_teacher" ON "course_schedules" ("organization_id", "teacher_id")`);

    await q.query(`ALTER TABLE "course_sessions" ADD COLUMN "schedule_id" uuid`);
    await q.query(`
      INSERT INTO "course_schedules" ("organization_id", "course_id", "teacher_id", "start_date", "end_date")
      SELECT c."organization_id", c."id", c."teacher_id",
             LEAST(
               COALESCE(c."start_date", (c."created_at" AT TIME ZONE 'Asia/Tashkent')::date),
               COALESCE(c."end_date", COALESCE(c."start_date", (c."created_at" AT TIME ZONE 'Asia/Tashkent')::date))
             ),
             c."end_date"
        FROM "courses" c
       WHERE EXISTS (SELECT 1 FROM "course_sessions" s WHERE s."course_id" = c."id")
    `);
    await q.query(`
      UPDATE "course_sessions" s SET "schedule_id" = sc."id"
        FROM "course_schedules" sc
       WHERE sc."course_id" = s."course_id"
    `);
    await q.query(`ALTER TABLE "course_sessions" ALTER COLUMN "schedule_id" SET NOT NULL`);
    await q.query(`
      ALTER TABLE "course_sessions" ADD CONSTRAINT "fk_course_sessions_schedule_id_org"
        FOREIGN KEY ("schedule_id", "organization_id")
        REFERENCES "course_schedules" ("id", "organization_id") ON DELETE CASCADE
    `);
    // The slot is unique within a schedule now. Two versions of one schedule
    // can perfectly well share Monday 15:00, one before a change and one after.
    await q.query(`ALTER TABLE "course_sessions" DROP CONSTRAINT "uq_course_sessions_slot"`);
    await q.query(`
      ALTER TABLE "course_sessions" ADD CONSTRAINT "uq_course_sessions_slot"
        UNIQUE ("schedule_id", "day_of_week", "start_time")
    `);
    await q.query(`CREATE INDEX "ix_course_sessions_schedule" ON "course_sessions" ("schedule_id")`);

    // ── Lessons ─────────────────────────────────────────────────────────
    await q.query(`CREATE TABLE "course_lessons" (
      ${BASE}, ${UPDATED},
      "course_id" uuid NOT NULL,
      "schedule_id" uuid NOT NULL,
      "session_id" uuid NOT NULL,
      "original_date" date NOT NULL,
      "date" date NOT NULL,
      "start_time" time NOT NULL,
      "end_time" time NOT NULL,
      "room_id" uuid,
      "teacher_id" uuid,
      "moved_at" TIMESTAMP WITH TIME ZONE,
      "move_reason" character varying(300),
      "moved_by_type" character varying(10),
      "moved_by_id" uuid,
      "attendance_completed_at" TIMESTAMP WITH TIME ZONE,
      "attendance_completed_by_type" character varying(10),
      "attendance_completed_by_id" uuid,
      ${orgKey('course_lessons')},
      ${fk('course_lessons', 'course_id', 'courses', 'CASCADE')},
      ${fk('course_lessons', 'schedule_id', 'course_schedules', 'CASCADE')},
      ${fk('course_lessons', 'session_id', 'course_sessions', 'CASCADE')},
      ${fk('course_lessons', 'room_id', 'rooms', 'SET NULL')},
      ${fk('course_lessons', 'teacher_id', 'teachers', 'SET NULL')},
      CONSTRAINT "ck_course_lessons_times" CHECK ("end_time" > "start_time"),
      CONSTRAINT "ck_course_lessons_moved_by" CHECK (
        "moved_by_type" IS NULL OR "moved_by_type" IN ('user', 'admin')
      ),
      CONSTRAINT "ck_course_lessons_attendance_by" CHECK (
        "attendance_completed_by_type" IS NULL OR "attendance_completed_by_type" IN ('user', 'admin')
      ),
      CONSTRAINT "uq_course_lessons_identity" UNIQUE ("session_id", "original_date")
    )`);
    await q.query(`CREATE INDEX "ix_course_lessons_date" ON "course_lessons" ("organization_id", "date")`);
    await q.query(`CREATE INDEX "ix_course_lessons_original" ON "course_lessons" ("organization_id", "original_date")`);
    await q.query(`CREATE INDEX "ix_course_lessons_course" ON "course_lessons" ("course_id", "date")`);
    await q.query(`CREATE INDEX "ix_course_lessons_schedule" ON "course_lessons" ("schedule_id")`);
    await q.query(`CREATE INDEX "ix_course_lessons_teacher" ON "course_lessons" ("organization_id", "teacher_id")`);

    // ── Attendance ──────────────────────────────────────────────────────
    await q.query(`CREATE TABLE "course_attendance" (
      ${BASE}, ${UPDATED},
      "lesson_id" uuid NOT NULL,
      "student_id" uuid NOT NULL,
      "status" character varying(20) NOT NULL,
      "reason" character varying(300),
      "recorded_by_type" character varying(10) NOT NULL,
      "recorded_by_id" uuid NOT NULL,
      ${orgKey('course_attendance')},
      ${fk('course_attendance', 'lesson_id', 'course_lessons', 'CASCADE')},
      ${fk('course_attendance', 'student_id', 'students', 'CASCADE')},
      CONSTRAINT "ck_course_attendance_status" CHECK ("status" IN ('present', 'absent', 'late', 'excused')),
      CONSTRAINT "ck_course_attendance_by" CHECK ("recorded_by_type" IN ('user', 'admin')),
      CONSTRAINT "uq_course_attendance_mark" UNIQUE ("lesson_id", "student_id")
    )`);
    await q.query(`CREATE INDEX "ix_course_attendance_student" ON "course_attendance" ("student_id")`);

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

    // ── Who was in a group on a given date ──────────────────────────────
    await q.query(`ALTER TABLE "enrollments" ADD COLUMN "ended_on" date`);
    await q.query(`
      UPDATE "enrollments"
         SET "ended_on" = GREATEST("enrollment_date", ("updated_at" AT TIME ZONE 'Asia/Tashkent')::date)
       WHERE "status" <> 'active'
    `);

    // ── Roles ───────────────────────────────────────────────────────────
    await q.query(`
      UPDATE "roles"
         SET "permissions" = "permissions" || ARRAY['groups.schedules', 'groups.attendance']
       WHERE 'groups.update' = ANY ("permissions")
    `);
    await q.query(`
      UPDATE "roles"
         SET "permissions" = "permissions" || ARRAY['myLessons.attendance']
       WHERE "code" = 'teacher' AND 'myLessons.view' = ANY ("permissions")
    `);
    // A centre may already have its own role called "Teacher". The name is
    // unique per organization, so it gets the second name rather than no role:
    // creating a teacher's sign-in looks the role up by its code.
    for (const name of ['Teacher', 'EduWay teacher']) {
      await q.query(
        `INSERT INTO "roles" ("organization_id", "name", "code", "permissions")
         SELECT o."id", $1::varchar, 'teacher', $2::text[]
           FROM "organizations" o
          WHERE o."type" = 'course_center'
            AND NOT EXISTS (SELECT 1 FROM "roles" r WHERE r."organization_id" = o."id" AND r."code" = 'teacher')
            AND NOT EXISTS (
              SELECT 1 FROM "roles" r WHERE r."organization_id" = o."id" AND lower(r."name") = lower($1::varchar)
            )`,
        [name, CENTRE_TEACHER],
      );
    }
  }

  public async down(q: QueryRunner): Promise<void> {
    // Teacher sign-ins at centres survive as ordinary accounts with no role,
    // which open nothing; the role itself is RESTRICT, so it is cleared first.
    await q.query(`
      UPDATE "users" u SET "role_id" = NULL
        FROM "roles" r, "organizations" o
       WHERE r."id" = u."role_id" AND r."code" = 'teacher'
         AND o."id" = r."organization_id" AND o."type" = 'course_center'
    `);
    await q.query(`
      DELETE FROM "roles" r USING "organizations" o
       WHERE o."id" = r."organization_id" AND o."type" = 'course_center' AND r."code" = 'teacher'
    `);
    await q.query(`
      UPDATE "roles"
         SET "permissions" = array_remove(
           array_remove(array_remove("permissions", 'groups.schedules'), 'groups.attendance'),
           'myLessons.attendance'
         )
    `);

    await q.query(`ALTER TABLE "enrollments" DROP COLUMN IF EXISTS "ended_on"`);
    await q.query(`DROP TABLE IF EXISTS "course_attendance" CASCADE`);
    await q.query(`DROP TABLE IF EXISTS "course_lessons" CASCADE`);

    // Back to one flat list per group: the slots of each group's running
    // schedule. Anything else — ended versions, other schedules — cannot be
    // expressed there. `DISTINCT ON` keeps the newest copy of a slot.
    await q.query(`ALTER TABLE "course_sessions" DROP CONSTRAINT "uq_course_sessions_slot"`);
    await q.query(`
      DELETE FROM "course_sessions" s USING "course_schedules" sc
       WHERE sc."id" = s."schedule_id"
         AND sc."end_date" IS NOT NULL AND sc."end_date" < CURRENT_DATE
    `);
    await q.query(`
      DELETE FROM "course_sessions" s
       WHERE s."id" NOT IN (
         SELECT DISTINCT ON ("course_id", "day_of_week", "start_time") "id"
           FROM "course_sessions"
          ORDER BY "course_id", "day_of_week", "start_time", "created_at" DESC
       )
    `);
    await q.query(`DROP INDEX IF EXISTS "ix_course_sessions_schedule"`);
    await q.query(`ALTER TABLE "course_sessions" DROP CONSTRAINT "fk_course_sessions_schedule_id_org"`);
    await q.query(`ALTER TABLE "course_sessions" DROP COLUMN "schedule_id"`);
    await q.query(`
      ALTER TABLE "course_sessions" ADD CONSTRAINT "uq_course_sessions_slot"
        UNIQUE ("course_id", "day_of_week", "start_time")
    `);
    await q.query(`DROP TABLE IF EXISTS "course_schedules" CASCADE`);
  }
}
