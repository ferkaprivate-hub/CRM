import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Contract templates, and the contracts made from them for students.
 *
 * A template is the organization's own Word file with placeholders in braces
 * (`{studentfullname}`). It is kept in the database rather than object storage:
 * a few hundred kilobytes at most, it belongs to one tenant, and RLS then
 * guards it exactly like every other row — there is no second place for a
 * missing tenant check to leak a contract from.
 *
 * A **student contract keeps its own filled-in file** (Word, and PDF when the
 * converter was reachable), plus the values that went in and the template's
 * name. Editing or deleting the template later must not change a contract
 * that was already printed and signed, so nothing is re-rendered from the
 * template after the fact. `pdf_ready` is generated from the PDF column so a
 * list can say which contracts have one without loading the file.
 *
 * Existing "Full access" and "Staff member" roles get the new permissions, so
 * the people who could do everything still can; the director decides about
 * everyone else. Permission strings are written out; see the Constraints
 * migration for why.
 */

const NEW_PERMISSIONS = ['contracts.view', 'contracts.create', 'contracts.update', 'contracts.delete', 'students.contracts'];

export class Contracts1790000000000 implements MigrationInterface {
  name = 'Contracts1790000000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "contract_templates" (
      "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "organization_id" uuid NOT NULL REFERENCES "organizations" ("id") ON DELETE CASCADE,
      "name" character varying(200) NOT NULL,
      "file_name" character varying(255) NOT NULL,
      "size" integer NOT NULL,
      "content" bytea NOT NULL,
      "placeholders" text[] NOT NULL DEFAULT '{}',
      "uploaded_by_id" uuid,
      CONSTRAINT "uq_contract_templates_id_org" UNIQUE ("id", "organization_id"),
      CONSTRAINT "ck_contract_templates_name" CHECK (btrim("name") <> ''),
      CONSTRAINT "fk_contract_templates_uploaded_by_id_org" FOREIGN KEY ("uploaded_by_id", "organization_id")
        REFERENCES "users" ("id", "organization_id") ON DELETE SET NULL ("uploaded_by_id")
    )`);
    await q.query(`CREATE INDEX "ix_contract_templates_org" ON "contract_templates" ("organization_id")`);

    await q.query(`CREATE TABLE "student_contracts" (
      "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "organization_id" uuid NOT NULL REFERENCES "organizations" ("id") ON DELETE CASCADE,
      "student_id" uuid NOT NULL,
      "template_id" uuid,
      "template_name" character varying(200) NOT NULL,
      "field_values" jsonb NOT NULL DEFAULT '{}',
      "docx" bytea NOT NULL,
      "pdf" bytea,
      "pdf_ready" boolean GENERATED ALWAYS AS ("pdf" IS NOT NULL) STORED,
      "created_by_id" uuid,
      CONSTRAINT "uq_student_contracts_id_org" UNIQUE ("id", "organization_id"),
      CONSTRAINT "fk_student_contracts_student_id_org" FOREIGN KEY ("student_id", "organization_id")
        REFERENCES "students" ("id", "organization_id") ON DELETE CASCADE,
      CONSTRAINT "fk_student_contracts_template_id_org" FOREIGN KEY ("template_id", "organization_id")
        REFERENCES "contract_templates" ("id", "organization_id") ON DELETE SET NULL ("template_id"),
      CONSTRAINT "fk_student_contracts_created_by_id_org" FOREIGN KEY ("created_by_id", "organization_id")
        REFERENCES "users" ("id", "organization_id") ON DELETE SET NULL ("created_by_id")
    )`);
    await q.query(`CREATE INDEX "ix_student_contracts_student" ON "student_contracts" ("organization_id", "student_id", "created_at" DESC)`);

    for (const table of ['contract_templates', 'student_contracts']) {
      await q.query(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY`);
      await q.query(`
        CREATE POLICY "${table}_tenant_isolation" ON "${table}"
          FOR ALL TO crm_app
          USING ("organization_id" = current_setting('app.org_id', true)::uuid)
          WITH CHECK ("organization_id" = current_setting('app.org_id', true)::uuid)
      `);
      await q.query(`
        CREATE POLICY "${table}_admin_access" ON "${table}"
          FOR ALL TO crm_admin USING (true) WITH CHECK (true)
      `);
      await q.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON "${table}" TO crm_app, crm_admin`);
    }

    await q.query(
      `UPDATE "roles"
          SET "permissions" = ARRAY(SELECT DISTINCT unnest("permissions" || $1::text[]) ORDER BY 1)
        WHERE "code" IN ('full_access', 'staff')`,
      [NEW_PERMISSIONS],
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(
      `UPDATE "roles" SET "permissions" = ARRAY(SELECT p FROM unnest("permissions") p WHERE p <> ALL($1::text[]))`,
      [NEW_PERMISSIONS],
    );
    await q.query(`DROP TABLE IF EXISTS "student_contracts"`);
    await q.query(`DROP TABLE IF EXISTS "contract_templates"`);
  }
}
