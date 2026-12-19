import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * An expense may belong to a branch (the owner's decision of 2026-12-19), so
 * the dashboard can show a branch its own expenses and net income.
 *
 * The column is empty on every expense there is, so nothing is rewritten and
 * the constraint has nothing to refuse. Deleting a branch clears only this
 * column: the money was spent whether or not the branch is still there.
 *
 * `down` drops the column, and with it which branch each expense was given.
 */
export class ExpenseOffice1792200000000 implements MigrationInterface {
  name = 'ExpenseOffice1792200000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "expenses" ADD COLUMN "office_id" uuid`);
    await q.query(`
      ALTER TABLE "expenses" ADD CONSTRAINT "fk_expenses_office_id_org"
        FOREIGN KEY ("office_id", "organization_id")
        REFERENCES "offices" ("id", "organization_id")
        ON DELETE SET NULL ("office_id")
    `);
    await q.query(`CREATE INDEX "ix_expenses_office" ON "expenses" ("organization_id", "office_id")`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP INDEX "ix_expenses_office"`);
    await q.query(`ALTER TABLE "expenses" DROP CONSTRAINT "fk_expenses_office_id_org"`);
    await q.query(`ALTER TABLE "expenses" DROP COLUMN "office_id"`);
  }
}
