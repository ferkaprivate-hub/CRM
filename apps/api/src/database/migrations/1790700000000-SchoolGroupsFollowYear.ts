import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * A private school's group no longer has a weekly list (the owner's decision).
 * Its lessons are the timetable's, reached through the classes connected to it,
 * so the list SchoolWeeklyLists kept on the group only repeated them, and could
 * disagree. Every slot with no schedule is a school's, and they go; `schedule_id`
 * is required again, as it was before, and the index that kept a list unique
 * goes with the list.
 *
 * A school's group now ends with the school year of its classes. A group with a
 * class connected takes that year's last day here; one with none keeps the end
 * date it has, because clearing it would bill a finished group's students for
 * every month since it finished.
 *
 * `down` puts the column and index back, but not the deleted slots or the old
 * end dates: restore from the backup taken before release for those.
 */
export class SchoolGroupsFollowYear1790700000000 implements MigrationInterface {
  name = 'SchoolGroupsFollowYear1790700000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`DELETE FROM "course_sessions" WHERE "schedule_id" IS NULL`);
    await q.query(`DROP INDEX IF EXISTS "uq_course_sessions_weekly_slot"`);
    await q.query(`ALTER TABLE "course_sessions" ALTER COLUMN "schedule_id" SET NOT NULL`);

    await q.query(`
      UPDATE "courses" c
         SET "end_date" = linked."last_day"
        FROM (
          SELECT k."organization_id", k."course_id", MAX(y."end_date") AS "last_day"
            FROM "classes" k
            JOIN "academic_years" y
              ON y."id" = k."academic_year_id" AND y."organization_id" = k."organization_id"
           WHERE k."course_id" IS NOT NULL
           GROUP BY k."organization_id", k."course_id"
        ) linked
       WHERE c."id" = linked."course_id" AND c."organization_id" = linked."organization_id"
    `);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "course_sessions" ALTER COLUMN "schedule_id" DROP NOT NULL`);
    await q.query(`
      CREATE UNIQUE INDEX "uq_course_sessions_weekly_slot"
        ON "course_sessions" ("course_id", "day_of_week", "start_time")
        WHERE "schedule_id" IS NULL
    `);
  }
}
