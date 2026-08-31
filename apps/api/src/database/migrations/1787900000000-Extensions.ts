import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Extensions and the two database roles the API connects as.
 *
 * Roles are created here rather than out-of-band so that a fresh `docker
 * compose up` followed by `migration:run` produces a working database with no
 * manual steps. Both are `NOSUPERUSER` and neither has `BYPASSRLS` — that is
 * the entire point. Row-level security is only a safety net if the account
 * running the queries is actually subject to it, and a superuser silently is
 * not.
 *
 *   crm_app    — the API's normal connection. Sees only the organization named
 *                by `app.org_id`, which the request transaction sets.
 *   crm_admin  — platform-admin routes. Still not a superuser; it is granted
 *                explicit BYPASSRLS-free access and relies on policies that
 *                admit it by name.
 */
export class Extensions1787900000000 implements MigrationInterface {
  name = 'Extensions1787900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // gen_random_uuid() for primary keys.
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "pgcrypto"`);
    // Trigram indexes back the global search, replacing raw filter-string
    // interpolation with parameterised ILIKE.
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "pg_trgm"`);

    const appPassword = process.env.DB_APP_PASSWORD ?? 'crm_app';
    const adminPassword = process.env.DB_ADMIN_PASSWORD ?? 'crm_admin';

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'crm_app') THEN
          CREATE ROLE crm_app LOGIN PASSWORD ${quote(appPassword)}
            NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
        ELSE
          ALTER ROLE crm_app WITH LOGIN PASSWORD ${quote(appPassword)}
            NOSUPERUSER NOCREATEDB NOCREATEROLE;
        END IF;

        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'crm_admin') THEN
          CREATE ROLE crm_admin LOGIN PASSWORD ${quote(adminPassword)}
            NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
        ELSE
          ALTER ROLE crm_admin WITH LOGIN PASSWORD ${quote(adminPassword)}
            NOSUPERUSER NOCREATEDB NOCREATEROLE;
        END IF;
      END
      $$;
    `);

    // Explicitly strip BYPASSRLS in case an earlier run or an operator granted
    // it. Without this the whole database layer of the guard stack is inert.
    await queryRunner.query(`ALTER ROLE crm_app NOBYPASSRLS`);
    await queryRunner.query(`ALTER ROLE crm_admin NOBYPASSRLS`);

    await queryRunner.query(`GRANT USAGE ON SCHEMA public TO crm_app, crm_admin`);

    // Tables created later by this migration set are owned by the migration
    // superuser; these defaults make sure the app roles can reach them without
    // a grant statement per table.
    await queryRunner.query(`
      ALTER DEFAULT PRIVILEGES IN SCHEMA public
        GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO crm_app, crm_admin
    `);
    await queryRunner.query(`
      ALTER DEFAULT PRIVILEGES IN SCHEMA public
        GRANT USAGE, SELECT ON SEQUENCES TO crm_app, crm_admin
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER DEFAULT PRIVILEGES IN SCHEMA public
        REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLES FROM crm_app, crm_admin
    `);
    await queryRunner.query(`
      ALTER DEFAULT PRIVILEGES IN SCHEMA public
        REVOKE USAGE, SELECT ON SEQUENCES FROM crm_app, crm_admin
    `);

    // DROP OWNED clears grants the roles still hold; without it DROP ROLE fails
    // with "role cannot be dropped because some objects depend on it".
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'crm_app') THEN
          EXECUTE 'DROP OWNED BY crm_app';
          EXECUTE 'DROP ROLE crm_app';
        END IF;
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'crm_admin') THEN
          EXECUTE 'DROP OWNED BY crm_admin';
          EXECUTE 'DROP ROLE crm_admin';
        END IF;
      END
      $$;
    `);

    // pg_trgm and pgcrypto are intentionally left installed: dropping an
    // extension another schema may depend on is more destructive than the
    // revert is worth.
  }
}

/** Single-quote a literal for embedding in a DO block. */
function quote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}
