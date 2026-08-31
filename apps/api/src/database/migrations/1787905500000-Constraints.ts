import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Everything the entity decorators cannot express: composite tenant-safe
 * foreign keys, partial unique indexes, CHECK constraints, trigram search
 * indexes, and the row-level security policies.
 *
 * The literal value lists below are duplicated from `@edu/contracts` on
 * purpose. A migration is a historical record — if it imported the live
 * constant arrays, editing a union in the contracts package would silently
 * change the SQL of an already-applied migration and `migration:revert` would
 * no longer match what `up` created.
 */

/** Tenant-owned tables, in dependency order. */
const ORG_TABLES = [
  'users',
  'offices',
  'settings',
  'students',
  'teachers',
  'courses',
  'enrollments',
  'payments',
  'expenses',
  'discounts',
  'student_discounts',
  'action_logs',
];

/** Parents that children reference via `(id, organization_id)`. */
const COMPOSITE_PARENTS = ['students', 'courses', 'teachers', 'offices', 'discounts'];

/**
 * child table -> [[column, parent table, original constraint name], ...]
 *
 * The third element is the auto-generated name the schema migration gave the
 * plain single-column foreign key. `down()` has to restore each key under that
 * exact name, because the schema migration's own `down()` drops them by name —
 * revert it after a rename and it fails on a constraint that no longer exists.
 */
const COMPOSITE_CHILDREN: Record<string, [string, string, string][]> = {
  enrollments: [
    ['student_id', 'students', 'FK_307813fe255896d6ebf3e6cd55c'],
    ['course_id', 'courses', 'FK_b79d0bf01779fdf9cfb6b092af3'],
  ],
  payments: [
    ['student_id', 'students', 'FK_9fd5d6ef620b0140a67ff2d95c4'],
    ['course_id', 'courses', 'FK_c5fa169d2de9407d99f2c6e4fab'],
  ],
  student_discounts: [
    ['student_id', 'students', 'FK_55cb3baeb2f1cfea0bacc7cb4f1'],
    ['course_id', 'courses', 'FK_dfea0c0849d01cc06f7ba851dc7'],
    ['discount_id', 'discounts', 'FK_c0f7c2f875a169d40b2bcfaddb8'],
  ],
};

const ENUM_CHECKS: [string, string, string[]][] = [
  ['organizations', 'type', ['private_school', 'course_center']],
  ['organizations', 'status', ['active', 'suspended']],
  ['users', 'role', ['admin', 'member']],
  ['users', 'status', ['active', 'disabled']],
  ['admins', 'status', ['active', 'disabled']],
  ['registration_requests', 'org_type', ['private_school', 'course_center']],
  ['registration_requests', 'status', ['pending', 'approved', 'rejected']],
  ['students', 'status', ['active', 'inactive', 'graduated']],
  ['students', 'gender', ['male', 'female', 'other']],
  ['teachers', 'status', ['active', 'inactive']],
  ['enrollments', 'status', ['active', 'completed', 'withdrawn']],
  ['payments', 'status', ['pending', 'partial', 'paid', 'overdue']],
  ['payments', 'payment_type', ['monthly', 'one_time']],
  [
    'expenses',
    'category',
    ['rent', 'salaries', 'supplies', 'utilities', 'marketing', 'other'],
  ],
  ['discounts', 'type', ['amount', 'percent']],
  ['student_discounts', 'apply_to', ['all_months', 'specific_month']],
  ['chat_messages', 'sender', ['visitor', 'staff']],
  ['chat_threads', 'status', ['open', 'closed']],
  ['refresh_tokens', 'actor_type', ['user', 'admin']],
  ['notifications', 'actor_type', ['user', 'admin']],
];

/** GIN trigram indexes backing the parameterised global search. */
const TRIGRAM_INDEXES: [string, string][] = [
  ['students', 'first_name'],
  ['students', 'last_name'],
  ['students', 'phone'],
  ['teachers', 'first_name'],
  ['teachers', 'last_name'],
  ['courses', 'name'],
  ['offices', 'name'],
];

export class Constraints1787905500000 implements MigrationInterface {
  name = 'Constraints1787905500000';

  public async up(q: QueryRunner): Promise<void> {
    // ── 1. Composite tenant keys ────────────────────────────────────────
    // A child row must reference a parent *in the same organization*. Making
    // the foreign key span (id, organization_id) means a service bug cannot
    // enrol one tenant's student into another tenant's course — the database
    // rejects it outright rather than trusting every query to remember a
    // filter.
    for (const table of COMPOSITE_PARENTS) {
      await q.query(
        `ALTER TABLE "${table}" ADD CONSTRAINT "uq_${table}_id_org" UNIQUE ("id", "organization_id")`,
      );
    }

    for (const [child, refs] of Object.entries(COMPOSITE_CHILDREN)) {
      for (const [column, parent] of refs) {
        // Drop the single-column FK the schema migration generated. Looked up
        // by shape rather than by name: the generated names are content
        // hashes, and hard-coding them would break the moment an entity gains
        // a column.
        await q.query(`
          DO $$
          DECLARE target text;
          BEGIN
            SELECT tc.constraint_name INTO target
            FROM information_schema.table_constraints tc
            JOIN information_schema.key_column_usage kcu
              ON kcu.constraint_name = tc.constraint_name
             AND kcu.table_schema = tc.table_schema
            WHERE tc.table_schema = 'public'
              AND tc.table_name = '${child}'
              AND tc.constraint_type = 'FOREIGN KEY'
            GROUP BY tc.constraint_name
            HAVING count(*) = 1
               AND min(kcu.column_name) = '${column}'
            LIMIT 1;

            IF target IS NOT NULL THEN
              EXECUTE format('ALTER TABLE "${child}" DROP CONSTRAINT %I', target);
            END IF;
          END $$;
        `);

        await q.query(`
          ALTER TABLE "${child}"
            ADD CONSTRAINT "fk_${child}_${column}_org"
            FOREIGN KEY ("${column}", "organization_id")
            REFERENCES "${parent}" ("id", "organization_id")
            ON DELETE CASCADE
        `);
      }
    }

    // ── 2. One settings row per organization ────────────────────────────
    // Replaces the old random-integer id, which made a collision a coin flip.
    await q.query(
      `ALTER TABLE "settings" ADD CONSTRAINT "uq_settings_org" UNIQUE ("organization_id")`,
    );

    // ── 3. Billing integrity ────────────────────────────────────────────
    // `billing_month` must be the first of the month, so the partial unique
    // index below cannot be sidestepped by two rows differing only in day.
    await q.query(`
      ALTER TABLE "payments" ADD CONSTRAINT "ck_payments_billing_month_first"
        CHECK (date_trunc('month', "billing_month"::timestamp) = "billing_month"::timestamp)
    `);
    await q.query(
      `ALTER TABLE "payments" ADD CONSTRAINT "ck_payments_amounts" CHECK ("amount" >= 0 AND "amount_paid" >= 0 AND "amount_paid" <= "amount")`,
    );
    // Partial, not total: one-time payments legitimately repeat within a month,
    // monthly bills must not. This is what turns the "record a payment from two
    // tabs" race into a 409 instead of a duplicate bill.
    await q.query(`
      CREATE UNIQUE INDEX "ux_payments_monthly"
        ON "payments" ("student_id", "course_id", "billing_month")
        WHERE "payment_type" = 'monthly'
    `);

    // ── 4. Discount sanity ──────────────────────────────────────────────
    // The old schema accepted a 500% discount.
    await q.query(`
      ALTER TABLE "discounts" ADD CONSTRAINT "ck_discounts_value"
        CHECK (
          ("type" = 'percent' AND "value" >= 0 AND "value" <= 100)
          OR ("type" = 'amount' AND "value" >= 0)
        )
    `);
    // `target_month` and `apply_to` must agree — neither is meaningful alone.
    await q.query(`
      ALTER TABLE "student_discounts" ADD CONSTRAINT "ck_student_discounts_target"
        CHECK (("apply_to" = 'specific_month') = ("target_month" IS NOT NULL))
    `);
    await q.query(`
      ALTER TABLE "student_discounts" ADD CONSTRAINT "ck_student_discounts_month_first"
        CHECK (
          "target_month" IS NULL
          OR date_trunc('month', "target_month"::timestamp) = "target_month"::timestamp
        )
    `);

    // ── 5. Course date ordering ─────────────────────────────────────────
    await q.query(`
      ALTER TABLE "courses" ADD CONSTRAINT "ck_courses_date_order"
        CHECK ("start_date" IS NULL OR "end_date" IS NULL OR "start_date" <= "end_date")
    `);
    await q.query(`ALTER TABLE "courses" ADD CONSTRAINT "ck_courses_fee" CHECK ("monthly_fee" >= 0)`);
    await q.query(`ALTER TABLE "expenses" ADD CONSTRAINT "ck_expenses_amount" CHECK ("amount" >= 0)`);
    await q.query(
      `ALTER TABLE "enrollments" ADD CONSTRAINT "ck_enrollments_fee" CHECK ("individual_monthly_fee" IS NULL OR "individual_monthly_fee" >= 0)`,
    );

    // ── 6. Closed value sets ────────────────────────────────────────────
    // `payments.payment_method` is deliberately absent: its vocabulary is
    // per-organization data in `settings.payment_methods`, and hard-coding it
    // is exactly why the old schema rejected 'bank' while offering it.
    for (const [table, column, values] of ENUM_CHECKS) {
      const list = values.map((v) => `'${v}'`).join(', ');
      await q.query(`
        ALTER TABLE "${table}" ADD CONSTRAINT "ck_${table}_${column}"
          CHECK ("${column}" IS NULL OR "${column}" IN (${list}))
      `);
    }

    // ── 7. Telegram message ids must be unambiguous ─────────────────────
    // Inbound webhook routing finds a thread by this id, so two rows sharing
    // one would silently deliver a staff reply to the wrong conversation.
    await q.query(`
      CREATE UNIQUE INDEX "ux_chat_messages_telegram_id"
        ON "chat_messages" ("telegram_message_id")
        WHERE "telegram_message_id" IS NOT NULL
    `);

    // ── 8. Search indexes ───────────────────────────────────────────────
    for (const [table, column] of TRIGRAM_INDEXES) {
      await q.query(`
        CREATE INDEX "ix_trgm_${table}_${column}"
          ON "${table}" USING gin ("${column}" gin_trgm_ops)
      `);
    }

    // ── 9. Row-level security ───────────────────────────────────────────
    // The last line of defence. Every other layer depends on application code
    // remembering something; this one does not. `crm_app` has no BYPASSRLS, so
    // a query that forgets its tenant filter returns zero rows rather than
    // another organization's data.
    //
    // `current_setting(..., true)` returns NULL when unset, and
    // `organization_id = NULL` is never true — so an unscoped connection sees
    // nothing at all, which is the safe direction to fail.
    for (const table of ORG_TABLES) {
      await q.query(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY`);
      await q.query(`
        CREATE POLICY "${table}_tenant_isolation" ON "${table}"
          FOR ALL TO crm_app
          USING ("organization_id" = current_setting('app.org_id', true)::uuid)
          WITH CHECK ("organization_id" = current_setting('app.org_id', true)::uuid)
      `);
      // Platform-admin routes connect as crm_admin and legitimately work
      // across organizations; it is still not a superuser.
      await q.query(`
        CREATE POLICY "${table}_admin_access" ON "${table}"
          FOR ALL TO crm_admin USING (true) WITH CHECK (true)
      `);
    }

    // Tables created before these grants ran need them explicitly; ALTER
    // DEFAULT PRIVILEGES only affects objects created afterwards.
    await q.query(
      `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO crm_app, crm_admin`,
    );
    await q.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO crm_app, crm_admin`);
  }

  public async down(q: QueryRunner): Promise<void> {
    for (const table of ORG_TABLES) {
      await q.query(`DROP POLICY IF EXISTS "${table}_admin_access" ON "${table}"`);
      await q.query(`DROP POLICY IF EXISTS "${table}_tenant_isolation" ON "${table}"`);
      await q.query(`ALTER TABLE "${table}" DISABLE ROW LEVEL SECURITY`);
    }

    for (const [table, column] of TRIGRAM_INDEXES) {
      await q.query(`DROP INDEX IF EXISTS "ix_trgm_${table}_${column}"`);
    }

    await q.query(`DROP INDEX IF EXISTS "ux_chat_messages_telegram_id"`);

    for (const [table, column] of ENUM_CHECKS) {
      await q.query(`ALTER TABLE "${table}" DROP CONSTRAINT IF EXISTS "ck_${table}_${column}"`);
    }

    await q.query(`ALTER TABLE "enrollments" DROP CONSTRAINT IF EXISTS "ck_enrollments_fee"`);
    await q.query(`ALTER TABLE "expenses" DROP CONSTRAINT IF EXISTS "ck_expenses_amount"`);
    await q.query(`ALTER TABLE "courses" DROP CONSTRAINT IF EXISTS "ck_courses_fee"`);
    await q.query(`ALTER TABLE "courses" DROP CONSTRAINT IF EXISTS "ck_courses_date_order"`);
    await q.query(
      `ALTER TABLE "student_discounts" DROP CONSTRAINT IF EXISTS "ck_student_discounts_month_first"`,
    );
    await q.query(
      `ALTER TABLE "student_discounts" DROP CONSTRAINT IF EXISTS "ck_student_discounts_target"`,
    );
    await q.query(`ALTER TABLE "discounts" DROP CONSTRAINT IF EXISTS "ck_discounts_value"`);
    await q.query(`DROP INDEX IF EXISTS "ux_payments_monthly"`);
    await q.query(`ALTER TABLE "payments" DROP CONSTRAINT IF EXISTS "ck_payments_amounts"`);
    await q.query(
      `ALTER TABLE "payments" DROP CONSTRAINT IF EXISTS "ck_payments_billing_month_first"`,
    );
    await q.query(`ALTER TABLE "settings" DROP CONSTRAINT IF EXISTS "uq_settings_org"`);

    // Restore the plain single-column foreign keys under their ORIGINAL
    // generated names, so reverting this migration leaves byte-for-byte the
    // schema the previous one produced and that migration's own down() can
    // still find them.
    for (const [child, refs] of Object.entries(COMPOSITE_CHILDREN)) {
      for (const [column, parent, originalName] of refs) {
        await q.query(
          `ALTER TABLE "${child}" DROP CONSTRAINT IF EXISTS "fk_${child}_${column}_org"`,
        );
        await q.query(`
          ALTER TABLE "${child}"
            ADD CONSTRAINT "${originalName}"
            FOREIGN KEY ("${column}") REFERENCES "${parent}" ("id") ON DELETE CASCADE
        `);
      }
    }

    for (const table of COMPOSITE_PARENTS) {
      await q.query(`ALTER TABLE "${table}" DROP CONSTRAINT IF EXISTS "uq_${table}_id_org"`);
    }
  }
}
