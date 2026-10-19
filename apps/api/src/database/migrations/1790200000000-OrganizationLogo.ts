import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * An organization's own logo, uploaded by the platform from the admin
 * dashboard. Until there is one, the organization's panel shows EduWay's.
 *
 * Kept in Postgres like the contract files: a logo is small, and it needs no
 * object storage to be configured before it works. `logo_updated_at` is both
 * "has a logo" and the version the browser caches it under.
 */
export class OrganizationLogo1790200000000 implements MigrationInterface {
  name = 'OrganizationLogo1790200000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "organizations" ADD COLUMN "logo" bytea`);
    await q.query(`ALTER TABLE "organizations" ADD COLUMN "logo_content_type" character varying(40)`);
    await q.query(`ALTER TABLE "organizations" ADD COLUMN "logo_updated_at" TIMESTAMP WITH TIME ZONE`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "organizations" DROP COLUMN IF EXISTS "logo_updated_at"`);
    await q.query(`ALTER TABLE "organizations" DROP COLUMN IF EXISTS "logo_content_type"`);
    await q.query(`ALTER TABLE "organizations" DROP COLUMN IF EXISTS "logo"`);
  }
}
