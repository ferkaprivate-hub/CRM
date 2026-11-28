import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * A course centre's group is no longer switched on and off by hand, and its end
 * date is no longer typed (the owner's decisions of 2026-11-24). It starts on
 * its start date and ends when its last schedule ends, as
 * `CentreGroupDatesService` keeps it from now on.
 *
 * Every centre group is switched on: nothing reads the switch any more, and a
 * group left off would say one thing in the database and another on screen.
 * Its end date becomes its schedules' — the latest end among them, or none while
 * one runs on with no end or the group has no schedule at all. A typed end date
 * is dropped even where the group has no schedule; that was the owner's choice,
 * made knowing that students still in such a group are billed for the months
 * since.
 *
 * Recorded months are not worked out again here: a recorded Oylik month stays
 * as agreed, and when this was written every centre on test billed Oylik and
 * production had no Kunlik at all. From now on a moved end in a group billed by
 * lessons works its months out again (`CentreGroupDatesService`).
 *
 * `down` cannot bring back the switches or the typed end dates: restore from the
 * backup taken before release for those.
 */
export class CentreGroupsFollowSchedules1791000000000 implements MigrationInterface {
  name = 'CentreGroupsFollowSchedules1791000000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      UPDATE "courses" c
         SET "is_active" = true
        FROM "organizations" o
       WHERE o."id" = c."organization_id" AND o."type" = 'course_center' AND NOT c."is_active"
    `);
    await q.query(`
      UPDATE "courses" c
         SET "end_date" = derived."last_day"
        FROM (
          SELECT k."id", k."organization_id",
                 CASE WHEN COUNT(s."id") = 0 OR BOOL_OR(s."end_date" IS NULL) THEN NULL
                      ELSE MAX(s."end_date") END AS "last_day"
            FROM "courses" k
            JOIN "organizations" o ON o."id" = k."organization_id" AND o."type" = 'course_center'
            LEFT JOIN "course_schedules" s
              ON s."course_id" = k."id" AND s."organization_id" = k."organization_id"
           GROUP BY k."id", k."organization_id"
        ) derived
       WHERE c."id" = derived."id" AND c."organization_id" = derived."organization_id"
         AND c."end_date" IS DISTINCT FROM derived."last_day"
    `);
  }

  public async down(): Promise<void> {
    // Nothing to undo in the schema; the old switches and end dates are in the backup.
  }
}
