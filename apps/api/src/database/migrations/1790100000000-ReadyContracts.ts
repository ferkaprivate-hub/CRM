import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Ready-made contracts: a template is now a contract for a particular class and
 * subject — "Grade 2-A, Mathematics" — with its own title and Word file.
 *
 * A private school ties it to a specific class (`class_id`) and one of its
 * subjects (`subject_id`); a course centre, which has no classes, to a subject
 * from its settings (`subject_name`, text, because a centre's subjects are a
 * list in `settings`, not rows). Both links are SET NULL: deleting a class or
 * archiving a subject must not delete the contract, only leave it unmatched.
 *
 * A student contract copies the class and subject names at the moment it was
 * made, for the same reason it copies the title: what was signed must still
 * read the same after the template or the class is renamed.
 */
export class ReadyContracts1790100000000 implements MigrationInterface {
  name = 'ReadyContracts1790100000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "contract_templates" ADD COLUMN "class_id" uuid`);
    await q.query(`ALTER TABLE "contract_templates" ADD COLUMN "subject_id" uuid`);
    await q.query(`ALTER TABLE "contract_templates" ADD COLUMN "subject_name" character varying(200)`);
    await q.query(`
      ALTER TABLE "contract_templates" ADD CONSTRAINT "fk_contract_templates_class_id_org"
        FOREIGN KEY ("class_id", "organization_id") REFERENCES "classes" ("id", "organization_id") ON DELETE SET NULL ("class_id")
    `);
    await q.query(`
      ALTER TABLE "contract_templates" ADD CONSTRAINT "fk_contract_templates_subject_id_org"
        FOREIGN KEY ("subject_id", "organization_id") REFERENCES "subjects" ("id", "organization_id") ON DELETE SET NULL ("subject_id")
    `);
    await q.query(`CREATE INDEX "ix_contract_templates_class" ON "contract_templates" ("organization_id", "class_id")`);

    await q.query(`ALTER TABLE "student_contracts" ADD COLUMN "class_name" character varying(100)`);
    await q.query(`ALTER TABLE "student_contracts" ADD COLUMN "subject_name" character varying(200)`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "student_contracts" DROP COLUMN IF EXISTS "subject_name"`);
    await q.query(`ALTER TABLE "student_contracts" DROP COLUMN IF EXISTS "class_name"`);
    await q.query(`DROP INDEX IF EXISTS "ix_contract_templates_class"`);
    await q.query(`ALTER TABLE "contract_templates" DROP CONSTRAINT IF EXISTS "fk_contract_templates_subject_id_org"`);
    await q.query(`ALTER TABLE "contract_templates" DROP CONSTRAINT IF EXISTS "fk_contract_templates_class_id_org"`);
    await q.query(`ALTER TABLE "contract_templates" DROP COLUMN IF EXISTS "subject_name"`);
    await q.query(`ALTER TABLE "contract_templates" DROP COLUMN IF EXISTS "subject_id"`);
    await q.query(`ALTER TABLE "contract_templates" DROP COLUMN IF EXISTS "class_id"`);
  }
}
