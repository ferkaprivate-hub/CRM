import 'reflect-metadata';
import { config as loadDotenv } from 'dotenv';
import { buildPaymentTimeline as newBuild, summarizeTimeline as newSummarize } from '@edu/finance';
import { currentMonthKey } from '@edu/core';
import { AppDataSource } from '../../data-source';
import { Course, Enrollment, Payment, StudentDiscount } from '../../entities';
import {
  buildPaymentTimeline as oldBuild,
  summarizeTimeline as oldSummarize,
} from './legacy-engine';

loadDotenv();

/**
 * Differential test between the pre-rewrite browser engine and the new server
 * engine, over the real seeded dataset.
 *
 * This is worth more than any amount of reading the two implementations side by
 * side: it runs both over identical inputs and reports every field that
 * disagrees. Differences are expected — several were deliberate fixes — so the
 * script's job is to make each one visible and named, not to demand equality.
 */

const TZ = process.env.APP_TIMEZONE ?? 'Asia/Tashkent';

/** TypeORM entities are camelCase; the old engine reads snake_case rows. */
function toLegacyEnrollment(e: Enrollment) {
  return {
    student_id: e.studentId,
    course_id: e.courseId,
    enrollment_date: e.enrollmentDate,
    // The old column was NOT NULL defaulting to 0. Null is how the new schema
    // says "no override"; the old one could only say 0, and that is exactly the
    // scholarship bug this comparison should surface.
    individual_monthly_fee: e.individualMonthlyFee ?? 0,
  };
}

function toLegacyCourse(c: Course) {
  return {
    monthly_fee: c.monthlyFee,
    start_date: c.startDate,
    end_date: c.endDate,
  };
}

function toLegacyPayment(p: Payment) {
  return {
    id: p.id,
    student_id: p.studentId,
    course_id: p.courseId,
    amount: p.amount,
    amount_paid: p.amountPaid,
    billing_month: p.billingMonth,
    due_date: p.dueDate,
    status: p.status,
    payment_type: p.paymentType,
    payment_method: p.paymentMethod,
  };
}

function toLegacyDiscount(d: StudentDiscount) {
  return {
    student_id: d.studentId,
    course_id: d.courseId,
    apply_to: d.applyTo,
    target_month: d.targetMonth,
    discount: d.discount
      ? { name: d.discount.name, type: d.discount.type, value: d.discount.value }
      : null,
  };
}

interface Divergence {
  enrollment: string;
  field: string;
  monthKey?: string;
  oldValue: unknown;
  newValue: unknown;
  /** Which deliberate fix explains this, if any. */
  expected?: string;
}

/**
 * The two behaviour changes the rewrite made on purpose.
 *
 * Everything the comparison reports must match one of these. Anything left
 * over is an unintended change to how money is calculated, and fails the run.
 */

/**
 * A fee of 0 meant "full scholarship", but the old resolver was
 * `Number(fee) || course.monthly_fee` — and `0 || x` is `x`, so those students
 * were billed the full course fee. Nullable + `??` makes zero expressible.
 */
function isScholarshipFix(d: Divergence, scholarshipEnrollments: Set<string>): boolean {
  if (!scholarshipEnrollments.has(d.enrollment)) return false;
  return (
    ['amount', 'owed', 'baseFee'].includes(d.field) ||
    d.field.startsWith('summary.total')
  );
}

/**
 * `lastDayOfMonth` built a local-midnight Date and then called `toISOString()`.
 * East of UTC that converts back into the previous day, so every computed due
 * date landed one day early. The new implementation is pure string maths.
 */
function isDueDateTimezoneFix(d: Divergence): boolean {
  if (d.field !== 'dueDate') return false;
  if (typeof d.oldValue !== 'string' || typeof d.newValue !== 'string') return false;
  const oldMs = Date.parse(`${d.oldValue}T00:00:00Z`);
  const newMs = Date.parse(`${d.newValue}T00:00:00Z`);
  return newMs - oldMs === 86_400_000;
}

async function main(): Promise<void> {
  const ds = await AppDataSource.initialize();
  const monthKey = currentMonthKey(TZ);
  console.log(`Comparing engines for current month ${monthKey} (${TZ})\n`);

  const enrollments = await ds.getRepository(Enrollment).find({
    where: { status: 'active' },
    relations: { student: true },
  });
  const courses = await ds.getRepository(Course).find();
  const payments = await ds.getRepository(Payment).find();
  const discounts = await ds.getRepository(StudentDiscount).find({ relations: { discount: true } });

  const coursesById = new Map(courses.map((c) => [c.id, c]));

  const divergences: Divergence[] = [];
  /** Enrolments whose fee is a real 0 — the case the old resolver mis-billed. */
  const scholarshipEnrollments = new Set<string>();
  let comparedEnrollments = 0;
  let comparedMonths = 0;

  for (const enrollment of enrollments) {
    const course = coursesById.get(enrollment.courseId);
    if (!course) continue;

    const relevantPayments = payments.filter(
      (p) => p.studentId === enrollment.studentId && p.courseId === enrollment.courseId,
    );
    const relevantDiscounts = discounts.filter(
      (d) => d.studentId === enrollment.studentId && d.courseId === enrollment.courseId,
    );

    const label = `${enrollment.student?.firstName ?? '?'} ${enrollment.student?.lastName ?? ''} / ${course.name}`;
    if (Number(enrollment.individualMonthlyFee) === 0) scholarshipEnrollments.add(label);

    const oldEntries = oldBuild(
      toLegacyEnrollment(enrollment),
      toLegacyCourse(course),
      relevantPayments.map(toLegacyPayment),
      monthKey,
      relevantDiscounts.map(toLegacyDiscount),
    );

    const newEntries = newBuild(
      enrollment,
      course,
      relevantPayments,
      monthKey,
      relevantDiscounts.map((d) => ({
        studentId: d.studentId,
        courseId: d.courseId,
        applyTo: d.applyTo,
        targetMonth: d.targetMonth,
        discount: d.discount
          ? { name: d.discount.name, type: d.discount.type, value: d.discount.value }
          : null,
      })),
    );

    comparedEnrollments++;

    if (oldEntries.length !== newEntries.length) {
      divergences.push({
        enrollment: label,
        field: 'entryCount',
        oldValue: oldEntries.length,
        newValue: newEntries.length,
      });
    }

    const months = Math.min(oldEntries.length, newEntries.length);
    for (let i = 0; i < months; i++) {
      const o = oldEntries[i];
      const n = newEntries[i];
      comparedMonths++;
      for (const field of [
        'monthKey', 'status', 'amount', 'amountPaid', 'owed',
        'baseFee', 'discountAmount', 'discountName', 'paymentId', 'dueDate',
      ] as const) {
        const ov = (o as unknown as Record<string, unknown>)[field];
        const nv = (n as unknown as Record<string, unknown>)[field];
        if (ov !== nv) {
          divergences.push({ enrollment: label, field, monthKey: o.monthKey, oldValue: ov, newValue: nv });
        }
      }
    }

    const oldSummary = oldSummarize(oldEntries) as Record<string, number>;
    const newSummary = newSummarize(newEntries) as unknown as Record<string, number>;
    for (const key of Object.keys(oldSummary)) {
      if (oldSummary[key] !== newSummary[key]) {
        divergences.push({
          enrollment: label,
          field: `summary.${key}`,
          oldValue: oldSummary[key],
          newValue: newSummary[key],
        });
      }
    }
  }

  console.log(`Compared ${comparedEnrollments} enrolment(s), ${comparedMonths} month(s).\n`);

  // Classify every divergence against the deliberate fixes.
  for (const d of divergences) {
    if (isScholarshipFix(d, scholarshipEnrollments)) {
      d.expected = 'scholarship: fee 0 was billed as the full course fee';
    } else if (isDueDateTimezoneFix(d)) {
      d.expected = 'due date: old lastDayOfMonth lost a day east of UTC';
    }
  }

  const explained = divergences.filter((d) => d.expected);
  const unexplained = divergences.filter((d) => !d.expected);

  const byReason = new Map<string, Divergence[]>();
  for (const d of explained) {
    const list = byReason.get(d.expected!);
    if (list) list.push(d);
    else byReason.set(d.expected!, [d]);
  }

  console.log('Deliberate changes (expected):');
  for (const [reason, list] of byReason) {
    console.log(`  ${list.length.toString().padStart(3)} x  ${reason}`);
    const sample = list[0];
    console.log(
      `         e.g. ${sample.enrollment}${sample.monthKey ? ' ' + sample.monthKey : ''} ` +
        `${sample.field}: ${JSON.stringify(sample.oldValue)} -> ${JSON.stringify(sample.newValue)}`,
    );
  }

  console.log(`\nUnexplained divergences: ${unexplained.length}`);
  for (const d of unexplained.slice(0, 20)) {
    console.log(
      `  ${d.enrollment}${d.monthKey ? ' ' + d.monthKey : ''} ${d.field}: ` +
        `old=${JSON.stringify(d.oldValue)} new=${JSON.stringify(d.newValue)}`,
    );
  }

  await ds.destroy();

  if (unexplained.length > 0) {
    console.log('\nPARITY FAILED — the engines differ in a way the rewrite did not intend.');
    process.exit(1);
  }
  console.log('\nPARITY PASSED — every difference is an intended fix.');
}

main().catch((error) => {
  console.error('Parity run failed:', error);
  process.exit(1);
});
