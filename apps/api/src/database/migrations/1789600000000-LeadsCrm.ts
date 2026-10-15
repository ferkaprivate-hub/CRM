import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The platform's sales CRM, and the role that lets somebody other than the
 * owner sign in to it.
 *
 * None of these tables carries `organization_id`: a lead is a prospect, and a
 * prospect has no organization yet. They are therefore not tenant-scoped and
 * have no RLS policy — and so the application role is **revoked** from them
 * outright. Every query comes through the platform-admin connection, and
 * taking the tenant role's access away means a bug in a tenant-scoped service
 * cannot read a sales pipeline even by accident.
 *
 * Value lists are written out rather than imported from `@edu/contracts`; see
 * the note in the Constraints migration.
 *
 * Statuses are rows, not an enum, because the owner edits them. Exactly one is
 * the default (the partial unique index), and a status that leads still use
 * cannot be deleted (RESTRICT) — the service says so in a sentence instead of
 * leaving the owner to read a foreign-key error.
 *
 * `lead_comments.author_name` is copied, not joined: a member who leaves must
 * not turn their comments into "unknown".
 */
export class LeadsCrm1789600000000 implements MigrationInterface {
  name = 'LeadsCrm1789600000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "admins" ADD COLUMN "role" character varying(20) NOT NULL DEFAULT 'owner'`);
    await q.query(
      `ALTER TABLE "admins" ADD CONSTRAINT "ck_admins_role" CHECK ("role" IN ('owner', 'crm_member'))`,
    );

    await q.query(`CREATE TABLE "lead_statuses" (
      "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "name" character varying(60) NOT NULL,
      "color" character varying(20) NOT NULL DEFAULT 'slate',
      "position" integer NOT NULL DEFAULT 0,
      "is_default" boolean NOT NULL DEFAULT false,
      CONSTRAINT "ck_lead_statuses_name" CHECK (btrim("name") <> ''),
      CONSTRAINT "ck_lead_statuses_color" CHECK ("color" IN ('slate', 'sky', 'amber', 'violet', 'emerald', 'rose'))
    )`);
    await q.query(`CREATE UNIQUE INDEX "ux_lead_statuses_name" ON "lead_statuses" (lower("name"))`);
    await q.query(`CREATE UNIQUE INDEX "ux_lead_statuses_default" ON "lead_statuses" ("is_default") WHERE "is_default"`);

    // A starting set, so the page is usable on day one. They are ordinary rows
    // the owner can rename, recolour, reorder and delete.
    await q.query(`
      INSERT INTO "lead_statuses" ("name", "color", "position", "is_default") VALUES
        ('New', 'sky', 0, true),
        ('Contacted', 'amber', 1, false),
        ('Demo scheduled', 'violet', 2, false),
        ('Won', 'emerald', 3, false),
        ('Lost', 'rose', 4, false)
    `);

    await q.query(`CREATE TABLE "lead_campaigns" (
      "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "name" character varying(120) NOT NULL,
      "source" character varying(20) NOT NULL DEFAULT 'instagram',
      "code" character varying(24) NOT NULL,
      CONSTRAINT "ck_lead_campaigns_name" CHECK (btrim("name") <> ''),
      CONSTRAINT "ck_lead_campaigns_source" CHECK ("source" IN ('instagram', 'facebook', 'telegram', 'other')),
      CONSTRAINT "uq_lead_campaigns_code" UNIQUE ("code")
    )`);

    await q.query(`CREATE TABLE "leads" (
      "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "org_type" character varying(20) NOT NULL,
      "name" character varying(200) NOT NULL,
      "position" character varying(200) NOT NULL,
      "phone" character varying(20) NOT NULL,
      "message" text NOT NULL,
      "status_id" uuid NOT NULL REFERENCES "lead_statuses" ("id") ON DELETE RESTRICT,
      "assignee_id" uuid REFERENCES "admins" ("id") ON DELETE SET NULL,
      "campaign_id" uuid REFERENCES "lead_campaigns" ("id") ON DELETE SET NULL,
      CONSTRAINT "ck_leads_org_type" CHECK ("org_type" IN ('private_school', 'course_center'))
    )`);
    await q.query(`CREATE INDEX "ix_leads_status" ON "leads" ("status_id")`);
    await q.query(`CREATE INDEX "ix_leads_assignee" ON "leads" ("assignee_id")`);
    await q.query(`CREATE INDEX "ix_leads_campaign" ON "leads" ("campaign_id")`);
    await q.query(`CREATE INDEX "ix_leads_created" ON "leads" ("created_at" DESC)`);
    // The public form drops a repeat submission on this.
    await q.query(`CREATE INDEX "ix_leads_phone" ON "leads" ("phone", "created_at" DESC)`);

    await q.query(`CREATE TABLE "lead_comments" (
      "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "lead_id" uuid NOT NULL REFERENCES "leads" ("id") ON DELETE CASCADE,
      "author_id" uuid REFERENCES "admins" ("id") ON DELETE SET NULL,
      "author_name" character varying(200) NOT NULL,
      "body" text NOT NULL,
      CONSTRAINT "ck_lead_comments_body" CHECK (btrim("body") <> '')
    )`);
    await q.query(`CREATE INDEX "ix_lead_comments_lead" ON "lead_comments" ("lead_id", "created_at")`);

    for (const table of ['lead_statuses', 'lead_campaigns', 'leads', 'lead_comments']) {
      await q.query(`REVOKE ALL ON "${table}" FROM crm_app`);
      await q.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON "${table}" TO crm_admin`);
    }
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE IF EXISTS "lead_comments"`);
    await q.query(`DROP TABLE IF EXISTS "leads"`);
    await q.query(`DROP TABLE IF EXISTS "lead_campaigns"`);
    await q.query(`DROP TABLE IF EXISTS "lead_statuses"`);
    await q.query(`ALTER TABLE "admins" DROP CONSTRAINT IF EXISTS "ck_admins_role"`);
    await q.query(`ALTER TABLE "admins" DROP COLUMN IF EXISTS "role"`);
  }
}
