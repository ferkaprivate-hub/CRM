import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The organization the platform owner created straight from a lead — the end
 * of the sales pipeline. Like `registration_requests.organization_id`, it
 * records where an organization came from; it is also what stops a second one
 * being made from the same lead. SET NULL: deleting an organization leaves the
 * lead and its history in place.
 */
export class LeadOrganization1790300000000 implements MigrationInterface {
  name = 'LeadOrganization1790300000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "leads" ADD COLUMN "organization_id" uuid REFERENCES "organizations" ("id") ON DELETE SET NULL`,
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "leads" DROP COLUMN IF EXISTS "organization_id"`);
  }
}
