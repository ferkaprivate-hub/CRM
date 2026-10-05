import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Light or dark, remembered on the account like the interface language, so a
 * choice made on one computer follows the person to the next.
 *
 * `null` means never chosen, and the interface then shows light. Kept nullable
 * rather than defaulting to 'light' so "chose light" and "never chose" stay
 * distinguishable, as with `language`.
 */
export class Theme1789900000000 implements MigrationInterface {
  name = 'Theme1789900000000';

  public async up(q: QueryRunner): Promise<void> {
    for (const table of ['users', 'admins']) {
      await q.query(`ALTER TABLE "${table}" ADD COLUMN "theme" character varying(10)`);
      await q.query(
        `ALTER TABLE "${table}" ADD CONSTRAINT "ck_${table}_theme" CHECK ("theme" IS NULL OR "theme" IN ('light', 'dark'))`,
      );
    }
  }

  public async down(q: QueryRunner): Promise<void> {
    for (const table of ['users', 'admins']) {
      await q.query(`ALTER TABLE "${table}" DROP CONSTRAINT IF EXISTS "ck_${table}_theme"`);
      await q.query(`ALTER TABLE "${table}" DROP COLUMN IF EXISTS "theme"`);
    }
  }
}
