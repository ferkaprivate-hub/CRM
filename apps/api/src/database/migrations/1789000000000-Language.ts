import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Per-account interface language, plus the language a registration was filled
 * in (so the approval SMS can be sent in it).
 *
 * Nullable on purpose: `null` means "never chosen", and the client then follows
 * the browser. Defaulting every existing account to one language would silently
 * overrule the browser for people who never touched the switcher.
 *
 * The value list is written out rather than imported from `@edu/contracts` —
 * see the note in the Constraints migration.
 */
const TABLES = ['users', 'admins', 'registration_requests'];

export class Language1789000000000 implements MigrationInterface {
  name = 'Language1789000000000';

  public async up(q: QueryRunner): Promise<void> {
    for (const table of TABLES) {
      await q.query(`ALTER TABLE "${table}" ADD "language" varchar(2)`);
      await q.query(
        `ALTER TABLE "${table}" ADD CONSTRAINT "ck_${table}_language" CHECK ("language" IN ('uz', 'ru', 'en'))`,
      );
    }
  }

  public async down(q: QueryRunner): Promise<void> {
    for (const table of [...TABLES].reverse()) {
      await q.query(`ALTER TABLE "${table}" DROP CONSTRAINT IF EXISTS "ck_${table}_language"`);
      await q.query(`ALTER TABLE "${table}" DROP COLUMN IF EXISTS "language"`);
    }
  }
}
