import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Moving a student to another group at a course centre (the owner's decisions
 * of 2026-12-17, work item #23; design: board/designs/move-student.md).
 *
 * - `enrollments.ended_by_move`: he left this group for another by a move. He
 *   is billed up to his last day in an Oylik centre too, so the months he still
 *   owes stay owed (decision 5), and his last month is split by lessons.
 * - `enrollments.started_by_move`: he came into this group by a move. The
 *   month he joins is split by lessons whatever the centre's type.
 * - `enrollments.moved_to_course_id`: the group he went to, for the old
 *   group's list. Cleared if that group is deleted; billing reads only the flag
 *   above, so a deleted group never wipes a debt.
 *
 * The previous version of the API keeps working on this schema during the
 * release: the flags default to false, and it never reads them.
 */
export class MoveStudent1791900000000 implements MigrationInterface {
  name = 'MoveStudent1791900000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE "enrollments"
        ADD COLUMN "ended_by_move" boolean NOT NULL DEFAULT false,
        ADD COLUMN "started_by_move" boolean NOT NULL DEFAULT false,
        ADD COLUMN "moved_to_course_id" uuid,
        ADD CONSTRAINT "fk_enrollments_moved_to_course_id_org" FOREIGN KEY ("moved_to_course_id", "organization_id")
          REFERENCES "courses" ("id", "organization_id") ON DELETE SET NULL ("moved_to_course_id"),
        ADD CONSTRAINT "ck_enrollments_moved_to" CHECK ("moved_to_course_id" IS NULL OR "ended_by_move")
    `);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE "enrollments"
        DROP CONSTRAINT IF EXISTS "ck_enrollments_moved_to",
        DROP CONSTRAINT IF EXISTS "fk_enrollments_moved_to_course_id_org",
        DROP COLUMN IF EXISTS "moved_to_course_id",
        DROP COLUMN IF EXISTS "started_by_move",
        DROP COLUMN IF EXISTS "ended_by_move"
    `);
  }
}
