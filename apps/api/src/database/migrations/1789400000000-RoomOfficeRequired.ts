import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * A room must be in a branch.
 *
 * Rooms were created with an optional office, which left "which 101-xona?"
 * unanswerable the moment a second branch existed — and a camera hanging off
 * a room nobody can place is worse than no camera. Making it required is also
 * what lets a group's schedule offer only the rooms in its own branch.
 *
 * The foreign key changes with it. `ON DELETE SET NULL` cannot survive a NOT
 * NULL column, and cascading would be worse: deleting a branch would silently
 * take its rooms, their cameras and every lesson's location with it. RESTRICT
 * says what is actually true — empty the branch first.
 */
export class RoomOfficeRequired1789400000000 implements MigrationInterface {
  name = 'RoomOfficeRequired1789400000000';

  public async up(q: QueryRunner): Promise<void> {
    // Existing rooms join their organization's first branch, which is the
    // only branch at all for every organization that has rooms today.
    await q.query(`
      UPDATE "rooms" r SET "office_id" = (
        SELECT o."id" FROM "offices" o
         WHERE o."organization_id" = r."organization_id"
         ORDER BY o."created_at" ASC, o."id" ASC
         LIMIT 1
      )
      WHERE r."office_id" IS NULL
    `);

    // An organization with rooms but no branches cannot be fixed from here,
    // and failing with a sentence beats failing with a constraint violation.
    const orphans: { organization_id: string; rooms: string }[] = await q.query(
      `SELECT "organization_id", count(*)::text AS rooms FROM "rooms"
        WHERE "office_id" IS NULL GROUP BY "organization_id"`,
    );
    if (orphans.length > 0) {
      const detail = orphans.map((o) => `${o.organization_id} (${o.rooms})`).join(', ');
      throw new Error(
        `Cannot require a branch on rooms: these organizations have rooms but no office — ${detail}. ` +
          'Create an office for each, or delete the rooms, then run this migration again.',
      );
    }

    await q.query(`ALTER TABLE "rooms" DROP CONSTRAINT "fk_rooms_office_id_org"`);
    await q.query(`ALTER TABLE "rooms" ALTER COLUMN "office_id" SET NOT NULL`);
    await q.query(`
      ALTER TABLE "rooms" ADD CONSTRAINT "fk_rooms_office_id_org"
        FOREIGN KEY ("office_id", "organization_id")
        REFERENCES "offices" ("id", "organization_id")
        ON DELETE RESTRICT
    `);
    await q.query(`CREATE INDEX "ix_rooms_office" ON "rooms" ("organization_id", "office_id")`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP INDEX IF EXISTS "ix_rooms_office"`);
    await q.query(`ALTER TABLE "rooms" DROP CONSTRAINT "fk_rooms_office_id_org"`);
    await q.query(`ALTER TABLE "rooms" ALTER COLUMN "office_id" DROP NOT NULL`);
    await q.query(`
      ALTER TABLE "rooms" ADD CONSTRAINT "fk_rooms_office_id_org"
        FOREIGN KEY ("office_id", "organization_id")
        REFERENCES "offices" ("id", "organization_id")
        ON DELETE SET NULL ("office_id")
    `);
  }
}
