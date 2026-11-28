import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Schedules and attendance on groups are a course centre's (the owner's decision).
 * A private school plans lessons on its timetable and takes attendance in the
 * journal, so its groups go back to one plain weekly list with no dates.
 *
 * The CourseSchedules migration gave every group a schedule, schools' included.
 * Here a school's slots leave theirs: `schedule_id` becomes nullable, and null
 * means "this group's weekly list". Its teacher is the group's own, which that
 * migration only copied, so nothing is lost when the schedule goes.
 *
 * A school's list is unique per group, day and start time, as it always was. The
 * unique constraint on the schedule cannot say so, because nulls never collide.
 *
 * A school's role gives up the three permissions that opened these screens.
 */

const SCHOOL_ORG = `o."id" = t."organization_id" AND o."type" = 'private_school'`;

export class SchoolWeeklyLists1790500000000 implements MigrationInterface {
  name = 'SchoolWeeklyLists1790500000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "course_sessions" ALTER COLUMN "schedule_id" DROP NOT NULL`);

    // Normally each school group has exactly one schedule and this finds nothing.
    // It is for a group given more than one in between: a list holds a slot once,
    // so the newest copy stays. Nothing goes for being past its end date, because
    // a finished group's schedule ended with it, and the group keeps its list.
    await q.query(`
      DELETE FROM "course_sessions" t
       USING "organizations" o
       WHERE ${SCHOOL_ORG}
         AND t."id" NOT IN (
           SELECT DISTINCT ON ("course_id", "day_of_week", "start_time") "id"
             FROM "course_sessions"
            ORDER BY "course_id", "day_of_week", "start_time", "created_at" DESC
         )
    `);

    await q.query(`
      UPDATE "course_sessions" t SET "schedule_id" = NULL
        FROM "organizations" o
       WHERE ${SCHOOL_ORG}
    `);
    // Any lesson rows and attendance follow through their cascades.
    await q.query(`
      DELETE FROM "course_schedules" t
       USING "organizations" o
       WHERE ${SCHOOL_ORG}
    `);
    await q.query(`
      CREATE UNIQUE INDEX "uq_course_sessions_weekly_slot"
        ON "course_sessions" ("course_id", "day_of_week", "start_time")
        WHERE "schedule_id" IS NULL
    `);

    await q.query(`
      UPDATE "roles" t
         SET "permissions" = array_remove(
           array_remove(array_remove(t."permissions", 'groups.schedules'), 'groups.attendance'),
           'myLessons.attendance'
         )
        FROM "organizations" o
       WHERE ${SCHOOL_ORG}
    `);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP INDEX "uq_course_sessions_weekly_slot"`);

    // One schedule per group holding its list, exactly as CourseSchedules made them.
    await q.query(`
      INSERT INTO "course_schedules" ("organization_id", "course_id", "teacher_id", "start_date", "end_date")
      SELECT c."organization_id", c."id", c."teacher_id",
             LEAST(
               COALESCE(c."start_date", (c."created_at" AT TIME ZONE 'Asia/Tashkent')::date),
               COALESCE(c."end_date", COALESCE(c."start_date", (c."created_at" AT TIME ZONE 'Asia/Tashkent')::date))
             ),
             c."end_date"
        FROM "courses" c
       WHERE EXISTS (SELECT 1 FROM "course_sessions" s WHERE s."course_id" = c."id" AND s."schedule_id" IS NULL)
    `);
    await q.query(`
      UPDATE "course_sessions" s SET "schedule_id" = sc."id"
        FROM "course_schedules" sc
       WHERE sc."course_id" = s."course_id" AND s."schedule_id" IS NULL
    `);
    await q.query(`ALTER TABLE "course_sessions" ALTER COLUMN "schedule_id" SET NOT NULL`);

    await q.query(`
      UPDATE "roles" t
         SET "permissions" = t."permissions" || ARRAY['groups.schedules', 'groups.attendance']
        FROM "organizations" o
       WHERE ${SCHOOL_ORG} AND 'groups.update' = ANY (t."permissions")
    `);
    await q.query(`
      UPDATE "roles" t
         SET "permissions" = t."permissions" || ARRAY['myLessons.attendance']
        FROM "organizations" o
       WHERE ${SCHOOL_ORG} AND t."code" = 'teacher' AND 'myLessons.view' = ANY (t."permissions")
    `);
  }
}
