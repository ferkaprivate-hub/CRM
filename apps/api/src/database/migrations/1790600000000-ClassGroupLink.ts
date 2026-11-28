import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * A class can name the group it belongs to.
 *
 * A private school's timetable belongs to classes, and a group is what parents
 * pay through, so nothing connected the two: a group's page could not say what
 * lessons it has. One group can hold several classes (7-A and 7-B in "7-sinf"),
 * and a class is in at most one group, so the link sits on the class.
 *
 * Nothing is filled in: the school says which class is in which group, in the
 * timetable screen. A class row belongs to one academic year, so next year's 7-A
 * is connected again, and last year's keeps what it had. Deleting a group leaves
 * its classes with no group, never fewer classes.
 */
export class ClassGroupLink1790600000000 implements MigrationInterface {
  name = 'ClassGroupLink1790600000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "classes" ADD COLUMN "course_id" uuid`);
    await q.query(`
      ALTER TABLE "classes" ADD CONSTRAINT "fk_classes_course_id_org"
        FOREIGN KEY ("course_id", "organization_id")
        REFERENCES "courses" ("id", "organization_id")
        ON DELETE SET NULL ("course_id")
    `);
    await q.query(`CREATE INDEX "ix_classes_course" ON "classes" ("course_id")`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP INDEX "ix_classes_course"`);
    await q.query(`ALTER TABLE "classes" DROP CONSTRAINT "fk_classes_course_id_org"`);
    await q.query(`ALTER TABLE "classes" DROP COLUMN "course_id"`);
  }
}
