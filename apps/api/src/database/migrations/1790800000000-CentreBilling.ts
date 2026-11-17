import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * How a course centre bills (the owner's decisions of 2026-11-17).
 *
 * - A group bills `monthly` (Oylik, as every group did until now) or `daily`
 *   (Kunlik, by lessons), and a daily group carries the weekdays it meets on.
 *   Every existing group stays monthly, so no bill changes here.
 * - A group may name its Telegram chat, for the overdue warnings to come.
 * - A missed lesson in a daily group is "to'lanadi" or "to'lanmaydi". Marks
 *   already taken get the default: Kelmadi to'lanadi, Sababli to'lanmaydi.
 * - An every-month discount may start after the month a student joined.
 * - A centre's fee falls due on the 5th. Months not yet fully paid move there
 *   from the last day of the month; paid ones keep their date as history.
 *
 * - A payment row may hold more paid than billed: a Kunlik month lowered after
 *   it was paid shows the difference as overpaid.
 *
 * `down` drops the columns, moves those due dates back to the month's end, and
 * raises an overpaid month's amount to what was paid so the old rule holds.
 */
export class CentreBilling1790800000000 implements MigrationInterface {
  name = 'CentreBilling1790800000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "courses" ADD COLUMN "billing_type" varchar(10) NOT NULL DEFAULT 'monthly'`);
    await q.query(`ALTER TABLE "courses" ADD COLUMN "billing_weekdays" smallint[] NOT NULL DEFAULT '{}'::smallint[]`);
    await q.query(`ALTER TABLE "courses" ADD COLUMN "telegram_chat_id" varchar(50)`);
    await q.query(`
      ALTER TABLE "courses"
        ADD CONSTRAINT "chk_courses_billing_type" CHECK ("billing_type" IN ('monthly', 'daily')),
        ADD CONSTRAINT "chk_courses_billing_weekdays" CHECK ("billing_weekdays" <@ ARRAY[1,2,3,4,5,6,7]::smallint[]),
        ADD CONSTRAINT "chk_courses_daily_weekdays" CHECK ("billing_type" <> 'daily' OR cardinality("billing_weekdays") > 0)
    `);

    await q.query(`ALTER TABLE "course_attendance" ADD COLUMN "charged" boolean`);
    await q.query(`UPDATE "course_attendance" SET "charged" = ("status" = 'absent') WHERE "status" IN ('absent', 'excused')`);

    await q.query(`ALTER TABLE "student_discounts" ADD COLUMN "from_month" date`);
    await q.query(`
      ALTER TABLE "student_discounts"
        ADD CONSTRAINT "chk_student_discounts_from_month"
        CHECK ("from_month" IS NULL OR ("apply_to" = 'all_months' AND "from_month" = date_trunc('month', "from_month")::date))
    `);

    await q.query(`
      UPDATE "payments" p
         SET "due_date" = (date_trunc('month', p."billing_month") + interval '4 days')::date
        FROM "organizations" o
       WHERE o."id" = p."organization_id"
         AND o."type" = 'course_center'
         AND p."payment_type" = 'monthly'
         AND p."status" IN ('pending', 'partial', 'overdue')
    `);

    // A Kunlik month paid in full and then lowered by a to'lanmaydi lesson
    // keeps what was handed over: paid may now exceed the amount ("ortiqcha
    // to'langan", settled by hand). Recording a payment still refuses more
    // than is owed; the database keeps only the rule that nothing is negative.
    await q.query(`ALTER TABLE "payments" DROP CONSTRAINT "ck_payments_amounts"`);
    await q.query(`ALTER TABLE "payments" ADD CONSTRAINT "ck_payments_amounts" CHECK ("amount" >= 0 AND "amount_paid" >= 0)`);
  }

  public async down(q: QueryRunner): Promise<void> {
    // An overpaid month cannot exist under the old rule: its amount rises to what was paid.
    await q.query(`ALTER TABLE "payments" DROP CONSTRAINT "ck_payments_amounts"`);
    await q.query(`UPDATE "payments" SET "amount" = "amount_paid" WHERE "amount_paid" > "amount"`);
    await q.query(
      `ALTER TABLE "payments" ADD CONSTRAINT "ck_payments_amounts" CHECK ("amount" >= 0 AND "amount_paid" >= 0 AND "amount_paid" <= "amount")`,
    );
    await q.query(`
      UPDATE "payments" p
         SET "due_date" = (date_trunc('month', p."billing_month") + interval '1 month' - interval '1 day')::date
        FROM "organizations" o
       WHERE o."id" = p."organization_id"
         AND o."type" = 'course_center'
         AND p."payment_type" = 'monthly'
         AND p."status" IN ('pending', 'partial', 'overdue')
    `);
    await q.query(`ALTER TABLE "student_discounts" DROP CONSTRAINT "chk_student_discounts_from_month"`);
    await q.query(`ALTER TABLE "student_discounts" DROP COLUMN "from_month"`);
    await q.query(`ALTER TABLE "course_attendance" DROP COLUMN "charged"`);
    await q.query(`
      ALTER TABLE "courses"
        DROP CONSTRAINT "chk_courses_daily_weekdays",
        DROP CONSTRAINT "chk_courses_billing_weekdays",
        DROP CONSTRAINT "chk_courses_billing_type"
    `);
    await q.query(`ALTER TABLE "courses" DROP COLUMN "telegram_chat_id"`);
    await q.query(`ALTER TABLE "courses" DROP COLUMN "billing_weekdays"`);
    await q.query(`ALTER TABLE "courses" DROP COLUMN "billing_type"`);
  }
}
