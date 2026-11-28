import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Oylik or Kunlik becomes one switch for the whole course centre (the owner's
 * decision of 2026-11-24), in Settings → Funksiyalar, instead of a choice on
 * each group.
 *
 * - `settings.billing_type` holds it. A centre that already had a Kunlik group
 *   starts Kunlik; every other organization starts Oylik, so no bill changes.
 * - `courses.billing_type` goes. The lesson days stay on the group
 *   (`billing_weekdays`): the group form now asks for them whatever the type,
 *   so a later switch to Kunlik has something to count. Groups made before
 *   that keep none and bill the whole month until someone picks them.
 * - Switching is its own permission, `settings.billing`, because it rewrites
 *   every student's recorded months. A centre's "Full access" role gets it;
 *   the director has everything anyway.
 *
 * `down` puts the type back on each group (Kunlik only where the group has
 * lesson days, as the old CHECK demanded) and takes the permission away.
 */
export class CentreBillingSetting1790900000000 implements MigrationInterface {
  name = 'CentreBillingSetting1790900000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "settings" ADD COLUMN "billing_type" varchar(10) NOT NULL DEFAULT 'monthly'`);
    await q.query(
      `ALTER TABLE "settings" ADD CONSTRAINT "chk_settings_billing_type" CHECK ("billing_type" IN ('monthly', 'daily'))`,
    );
    await q.query(`
      UPDATE "settings" s
         SET "billing_type" = 'daily'
        FROM "organizations" o
       WHERE o."id" = s."organization_id"
         AND o."type" = 'course_center'
         AND EXISTS (
           SELECT 1 FROM "courses" c
            WHERE c."organization_id" = s."organization_id" AND c."billing_type" = 'daily'
         )
    `);

    await q.query(`
      ALTER TABLE "courses"
        DROP CONSTRAINT "chk_courses_daily_weekdays",
        DROP CONSTRAINT "chk_courses_billing_type"
    `);
    await q.query(`ALTER TABLE "courses" DROP COLUMN "billing_type"`);

    await q.query(`
      UPDATE "roles" r
         SET "permissions" = r."permissions" || ARRAY['settings.billing']
        FROM "organizations" o
       WHERE o."id" = r."organization_id"
         AND o."type" = 'course_center'
         AND r."code" = 'full_access'
         AND 'settings.view' = ANY (r."permissions")
         AND NOT ('settings.billing' = ANY (r."permissions"))
    `);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`UPDATE "roles" SET "permissions" = array_remove("permissions", 'settings.billing')`);

    await q.query(`ALTER TABLE "courses" ADD COLUMN "billing_type" varchar(10) NOT NULL DEFAULT 'monthly'`);
    await q.query(`
      UPDATE "courses" c
         SET "billing_type" = 'daily'
        FROM "settings" s
       WHERE s."organization_id" = c."organization_id"
         AND s."billing_type" = 'daily'
         AND cardinality(c."billing_weekdays") > 0
    `);
    await q.query(`
      ALTER TABLE "courses"
        ADD CONSTRAINT "chk_courses_billing_type" CHECK ("billing_type" IN ('monthly', 'daily')),
        ADD CONSTRAINT "chk_courses_daily_weekdays" CHECK ("billing_type" <> 'daily' OR cardinality("billing_weekdays") > 0)
    `);

    await q.query(`ALTER TABLE "settings" DROP CONSTRAINT "chk_settings_billing_type"`);
    await q.query(`ALTER TABLE "settings" DROP COLUMN "billing_type"`);
  }
}
