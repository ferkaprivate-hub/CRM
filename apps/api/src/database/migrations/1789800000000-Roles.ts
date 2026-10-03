import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Roles and permissions, for organizations and for the platform.
 *
 * **Organizations.** Each has one director — the account created when its
 * registration was approved — who is unrestricted and alone manages roles.
 * Everyone else holds one role, a named list of `<menu>.<action>` strings.
 * `users.role` stays: it still says whether an account is a *teacher*, which is
 * what limits a teacher to their own classes inside the school screens. It no
 * longer decides what anyone may open; the role does.
 *
 * **Nobody loses access on upgrade.** Per organization this creates:
 *  - "Full access": everything. Given to every admin except the director.
 *  - "Staff member": everything an ordinary member could do before — which was
 *    all of it except handing out tasks and seeing other people's.
 *  - "Teacher" (schools only): exactly the screens a teacher reached before.
 * Each carries a `code` so the interface can translate its name until the
 * director renames it; a role the director creates has none.
 *
 * **Platform.** The owner is unrestricted; a team member holds one
 * `admin_roles` row. Existing CRM members get "CRM member", which is what they
 * could do before: see their own leads, move them along, comment.
 *
 * `users.role_id` is a composite foreign key like every other cross-row
 * reference in a tenant table, and RESTRICT: a role somebody holds cannot be
 * deleted out from under them. The API says so in a sentence.
 *
 * Permission lists are written out rather than imported from
 * `@edu/contracts`; see the note in the Constraints migration.
 */

const FULL = [
  'dashboard.view',
  'tasks.view', 'tasks.create', 'tasks.update', 'tasks.delete', 'tasks.viewAll',
  'students.view', 'students.create', 'students.update', 'students.delete', 'students.tabel',
  'teachers.view', 'teachers.create', 'teachers.update', 'teachers.delete', 'teachers.accounts',
  'staff.view', 'staff.create', 'staff.update', 'staff.delete',
  'groups.view', 'groups.create', 'groups.update', 'groups.delete', 'groups.enroll',
  'cameras.view', 'cameras.manage',
  'payments.view', 'payments.create', 'payments.update', 'payments.delete',
  'debtors.view',
  'expenses.view', 'expenses.create', 'expenses.update', 'expenses.delete',
  'curriculum.view', 'curriculum.create', 'curriculum.update', 'curriculum.delete',
  'classes.view', 'classes.create', 'classes.update', 'classes.delete', 'classes.members',
  'schedule.view', 'schedule.create', 'schedule.update', 'schedule.delete',
  'journal.view', 'journal.update',
  'grades.view', 'grades.create', 'grades.update', 'grades.delete', 'grades.finals',
  'monitoring.view',
  'settings.view', 'settings.update',
];

const TASK_BOSS = ['tasks.create', 'tasks.update', 'tasks.delete', 'tasks.viewAll'];
const STAFF = FULL.filter((p) => !TASK_BOSS.includes(p));

const TEACHER = [
  'myLessons.view',
  'journal.view', 'journal.update',
  'grades.view', 'grades.create', 'grades.update', 'grades.delete', 'grades.finals',
];

const CRM_MEMBER = ['crm.view', 'crm.update', 'crm.comment'];

export class Roles1789800000000 implements MigrationInterface {
  name = 'Roles1789800000000';

  public async up(q: QueryRunner): Promise<void> {
    // ── Organization roles ──────────────────────────────────────────────
    await q.query(`CREATE TABLE "roles" (
      "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "organization_id" uuid NOT NULL REFERENCES "organizations" ("id") ON DELETE CASCADE,
      "name" character varying(80) NOT NULL,
      "code" character varying(30),
      "permissions" text[] NOT NULL DEFAULT '{}',
      CONSTRAINT "uq_roles_id_org" UNIQUE ("id", "organization_id"),
      CONSTRAINT "ck_roles_name" CHECK (btrim("name") <> '')
    )`);
    await q.query(`CREATE INDEX "ix_roles_org" ON "roles" ("organization_id")`);
    await q.query(`CREATE UNIQUE INDEX "ux_roles_name" ON "roles" ("organization_id", lower("name"))`);
    await q.query(`CREATE UNIQUE INDEX "ux_roles_code" ON "roles" ("organization_id", "code") WHERE "code" IS NOT NULL`);

    await q.query(`ALTER TABLE "roles" ENABLE ROW LEVEL SECURITY`);
    await q.query(`
      CREATE POLICY "roles_tenant_isolation" ON "roles"
        FOR ALL TO crm_app
        USING ("organization_id" = current_setting('app.org_id', true)::uuid)
        WITH CHECK ("organization_id" = current_setting('app.org_id', true)::uuid)
    `);
    // Sign-in reads a user's role before any tenant is bound, on crm_admin.
    await q.query(`
      CREATE POLICY "roles_admin_access" ON "roles"
        FOR ALL TO crm_admin USING (true) WITH CHECK (true)
    `);
    await q.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON "roles" TO crm_app, crm_admin`);

    await q.query(`ALTER TABLE "users" ADD COLUMN "role_id" uuid`);
    await q.query(`ALTER TABLE "users" ADD COLUMN "is_director" boolean NOT NULL DEFAULT false`);
    await q.query(`
      ALTER TABLE "users" ADD CONSTRAINT "fk_users_role_id_org"
        FOREIGN KEY ("role_id", "organization_id") REFERENCES "roles" ("id", "organization_id") ON DELETE RESTRICT
    `);
    await q.query(`CREATE INDEX "ix_users_role" ON "users" ("organization_id", "role_id")`);
    await q.query(`CREATE UNIQUE INDEX "ux_users_director" ON "users" ("organization_id") WHERE "is_director"`);

    // The director is the account the approval created: the organization's
    // earliest admin.
    await q.query(`
      UPDATE "users" u SET "is_director" = true
        FROM (
          SELECT DISTINCT ON ("organization_id") "id"
            FROM "users" WHERE "role" = 'admin'
            ORDER BY "organization_id", "created_at"
        ) d
       WHERE u."id" = d."id"
    `);

    await q.query(
      `INSERT INTO "roles" ("organization_id", "name", "code", "permissions")
       SELECT "id", 'Full access', 'full_access', $1::text[] FROM "organizations"`,
      [FULL],
    );
    await q.query(
      `INSERT INTO "roles" ("organization_id", "name", "code", "permissions")
       SELECT "id", 'Staff member', 'staff', $1::text[] FROM "organizations"`,
      [STAFF],
    );
    await q.query(
      `INSERT INTO "roles" ("organization_id", "name", "code", "permissions")
       SELECT "id", 'Teacher', 'teacher', $1::text[] FROM "organizations" WHERE "type" = 'private_school'`,
      [TEACHER],
    );

    const assign = (code: string, where: string) =>
      q.query(`
        UPDATE "users" u SET "role_id" = r."id"
          FROM "roles" r
         WHERE r."organization_id" = u."organization_id" AND r."code" = '${code}'
           AND NOT u."is_director" AND ${where}
      `);
    await assign('full_access', `u."role" = 'admin'`);
    await assign('staff', `u."role" = 'member'`);
    await assign('teacher', `u."role" = 'teacher'`);

    // ── Platform roles ──────────────────────────────────────────────────
    await q.query(`CREATE TABLE "admin_roles" (
      "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "name" character varying(80) NOT NULL,
      "permissions" text[] NOT NULL DEFAULT '{}',
      CONSTRAINT "ck_admin_roles_name" CHECK (btrim("name") <> '')
    )`);
    await q.query(`CREATE UNIQUE INDEX "ux_admin_roles_name" ON "admin_roles" (lower("name"))`);
    // Platform data, like the CRM: the tenant role has no business here.
    await q.query(`REVOKE ALL ON "admin_roles" FROM crm_app`);
    await q.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON "admin_roles" TO crm_admin`);

    await q.query(
      `ALTER TABLE "admins" ADD COLUMN "admin_role_id" uuid REFERENCES "admin_roles" ("id") ON DELETE RESTRICT`,
    );
    const [crm] = (await q.query(
      `INSERT INTO "admin_roles" ("name", "permissions") VALUES ('CRM member', $1::text[]) RETURNING "id"`,
      [CRM_MEMBER],
    )) as { id: string }[];
    await q.query(`UPDATE "admins" SET "admin_role_id" = $1 WHERE "role" = 'crm_member'`, [crm.id]);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "admins" DROP COLUMN IF EXISTS "admin_role_id"`);
    await q.query(`DROP TABLE IF EXISTS "admin_roles"`);
    await q.query(`DROP INDEX IF EXISTS "ux_users_director"`);
    await q.query(`DROP INDEX IF EXISTS "ix_users_role"`);
    await q.query(`ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "fk_users_role_id_org"`);
    await q.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "is_director"`);
    await q.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "role_id"`);
    await q.query(`DROP TABLE IF EXISTS "roles"`);
  }
}
