import 'reflect-metadata';
import { config as loadDotenv } from 'dotenv';
import { hash } from '@node-rs/argon2';
import { normalizePhone } from '@edu/core';
import { AppDataSource } from '../data-source';
import { defaultRoles } from '../../modules/roles/default-roles';
import {
  Admin,
  Course,
  Discount,
  Enrollment,
  Expense,
  Office,
  Organization,
  Role,
  Settings,
  Student,
  Teacher,
  User,
} from '../entities';

loadDotenv();

/**
 * Development fixture.
 *
 * **Two organizations, always.** A single-tenant seed cannot reveal a missing
 * `organization_id` filter — every row belongs to the only tenant, so a broken
 * query looks perfectly correct. With two, the first manual walk through the UI
 * either shows the other organization's data or it does not, and that is the
 * whole test.
 *
 * The two are deliberately asymmetric (different offices, fees, student counts,
 * discount shapes) so a leak shows up as obviously wrong content rather than a
 * plausible-looking duplicate.
 */

const ARGON = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;
const PASSWORD = 'seed-password-123';

async function main(): Promise<void> {
  const ds = await AppDataSource.initialize();
  // Seeding connects as the migration superuser, which bypasses RLS — that is
  // the point: it has to write into both organizations.
  console.log('Connected. Clearing existing data…');

  await ds.query('TRUNCATE organizations, admins, refresh_tokens, page_visits, chat_threads CASCADE');

  const passwordHash = await hash(PASSWORD, ARGON);

  // ── Platform admin ────────────────────────────────────────────────────────
  await ds.getRepository(Admin).save(
    ds.getRepository(Admin).create({
      phone: normalizePhone('900000001'),
      fullName: 'Platform Owner',
      passwordHash,
      status: 'active',
    }),
  );

  // ── Organization A: Bright Future, two offices, larger ────────────────────
  const orgA = await ds.getRepository(Organization).save(
    ds.getRepository(Organization).create({
      name: 'Bright Future Learning',
      type: 'course_center',
      phone: normalizePhone('712001010'),
      status: 'active',
    }),
  );

  // ── Organization B: Nova Academy, one office, smaller ─────────────────────
  const orgB = await ds.getRepository(Organization).save(
    ds.getRepository(Organization).create({
      name: 'Nova Academy',
      type: 'course_center',
      phone: normalizePhone('712002020'),
      status: 'active',
    }),
  );

  for (const [org, spec] of [
    [orgA, SPEC_A],
    [orgB, SPEC_B],
  ] as const) {
    const organizationId = org.id;

    await ds.getRepository(Settings).save(
      ds.getRepository(Settings).create({
        organizationId,
        paymentMethods: spec.paymentMethods,
        groupLevels: spec.levels,
        subjects: spec.subjects,
      }),
    );

    const offices = await ds.getRepository(Office).save(
      spec.offices.map((name) =>
        ds.getRepository(Office).create({ organizationId, name, isActive: true }),
      ),
    );

    // The same starting roles an approved organization gets; the first
    // account is the director and holds none.
    const roles = await ds.getRepository(Role).save(
      defaultRoles(org.type).map((r) => ds.getRepository(Role).create({ ...r, organizationId })),
    );
    const staffRole = roles.find((r) => r.code === 'staff')!;

    await ds.getRepository(User).save(
      spec.staff.map((s, i) =>
        ds.getRepository(User).create({
          organizationId,
          phone: normalizePhone(s.phone),
          fullName: s.fullName,
          position: s.position,
          role: i === 0 ? 'admin' : 'member',
          isDirector: i === 0,
          roleId: i === 0 ? null : staffRole.id,
          officeId: offices[0].id,
          passwordHash,
          status: 'active',
        }),
      ),
    );

    const teachers = await ds.getRepository(Teacher).save(
      spec.teachers.map((t) =>
        ds.getRepository(Teacher).create({
          organizationId,
          firstName: t.first,
          lastName: t.last,
          phone: normalizePhone(t.phone),
          subjects: t.subjects,
          status: 'active',
        }),
      ),
    );

    const courses = await ds.getRepository(Course).save(
      spec.courses.map((c, i) =>
        ds.getRepository(Course).create({
          organizationId,
          name: c.name,
          subject: c.subject,
          level: c.level,
          monthlyFee: c.fee,
          teacherId: teachers[i % teachers.length].id,
          officeId: offices[i % offices.length].id,
          startDate: c.startDate,
          endDate: c.endDate ?? null,
          isActive: true,
        }),
      ),
    );

    const students = await ds.getRepository(Student).save(
      spec.students.map((s, i) =>
        ds.getRepository(Student).create({
          organizationId,
          firstName: s.first,
          lastName: s.last,
          phone: normalizePhone(s.phone),
          guardianName: s.guardian,
          guardianPhone: normalizePhone(s.guardianPhone),
          status: 'active',
          officeId: offices[i % offices.length].id,
          subjects: [spec.subjects[i % spec.subjects.length]],
          studentNumber: i + 1,
        }),
      ),
    );

    await ds.getRepository(Discount).save(
      spec.discounts.map((d) =>
        ds.getRepository(Discount).create({
          organizationId,
          name: d.name,
          type: d.type,
          value: d.value,
          isActive: true,
        }),
      ),
    );

    // Every student joins the first group; a couple also join the second, so
    // the timeline has both single- and multi-enrollment cases.
    const enrollments: Enrollment[] = [];
    students.forEach((student, i) => {
      enrollments.push(
        ds.getRepository(Enrollment).create({
          organizationId,
          studentId: student.id,
          courseId: courses[0].id,
          enrollmentDate: spec.enrollFrom,
          status: 'active',
          // One student per org is on a scholarship — a real fee of zero, which
          // must stay distinguishable from "no override set".
          individualMonthlyFee: i === 0 ? 0 : null,
        }),
      );
      if (i % 2 === 1 && courses.length > 1) {
        enrollments.push(
          ds.getRepository(Enrollment).create({
            organizationId,
            studentId: student.id,
            courseId: courses[1].id,
            enrollmentDate: spec.enrollFrom,
            status: 'active',
            individualMonthlyFee: null,
          }),
        );
      }
    });
    await ds.getRepository(Enrollment).save(enrollments);

    await ds.getRepository(Expense).save(
      spec.expenses.map((e) =>
        ds.getRepository(Expense).create({
          organizationId,
          category: e.category,
          description: e.description,
          amount: e.amount,
          expenseDate: e.date,
        }),
      ),
    );

    console.log(
      `  ${org.name}: ${offices.length} office(s), ${spec.staff.length} staff, ` +
        `${teachers.length} teacher(s), ${courses.length} group(s), ` +
        `${students.length} student(s), ${enrollments.length} enrollment(s)`,
    );
  }

  console.log('\nSeed complete. Sign in with any phone below and the password:', PASSWORD);
  console.log('  platform admin       900000001');
  console.log('  Bright Future admin  901000001');
  console.log('  Nova Academy admin   902000001');

  await ds.destroy();
}

const SPEC_A = {
  paymentMethods: ['cash', 'card', 'transfer', 'bank'],
  levels: ['Beginner', 'Intermediate', 'Advanced'],
  subjects: ['English', 'Mathematics', 'Physics'],
  offices: ['Chilonzor Branch', 'Yunusobod Branch'],
  enrollFrom: '2026-03-01',
  staff: [
    { phone: '901000001', fullName: 'Aziza Karimova', position: 'Director' },
    { phone: '901000002', fullName: 'Bobur Tashkentov', position: 'Administrator' },
  ],
  teachers: [
    { first: 'Dilnoza', last: 'Rahimova', phone: '901100001', subjects: ['English'] },
    { first: 'Sardor', last: 'Aliyev', phone: '901100002', subjects: ['Mathematics', 'Physics'] },
  ],
  courses: [
    { name: 'English B1 Morning', subject: 'English', level: 'Intermediate', fee: 450000, startDate: '2026-03-01', endDate: null },
    { name: 'Mathematics Foundation', subject: 'Mathematics', level: 'Beginner', fee: 380000, startDate: '2026-03-01', endDate: '2026-12-31' },
  ],
  students: [
    { first: 'Jasur', last: 'Normatov', phone: '935000001', guardian: 'Nodira Normatova', guardianPhone: '935100001' },
    { first: 'Malika', last: 'Yusupova', phone: '935000002', guardian: 'Otabek Yusupov', guardianPhone: '935100002' },
    { first: 'Timur', last: 'Ergashev', phone: '935000003', guardian: 'Gulnora Ergasheva', guardianPhone: '935100003' },
    { first: 'Shahzoda', last: 'Qodirova', phone: '935000004', guardian: 'Rustam Qodirov', guardianPhone: '935100004' },
  ],
  discounts: [
    { name: 'Sibling discount', type: 'percent' as const, value: 15 },
    { name: 'Early payment', type: 'amount' as const, value: 50000 },
  ],
  expenses: [
    { category: 'rent' as const, description: 'Chilonzor branch rent', amount: 4000000, date: '2026-08-01' },
    { category: 'salaries' as const, description: 'Teaching staff, August', amount: 12000000, date: '2026-08-05' },
  ],
};

const SPEC_B = {
  paymentMethods: ['cash', 'transfer'],
  levels: ['Starter', 'Pro'],
  subjects: ['IT', 'Design'],
  offices: ['Nova Main Campus'],
  enrollFrom: '2026-05-01',
  staff: [{ phone: '902000001', fullName: 'Kamola Saidova', position: 'Founder' }],
  teachers: [{ first: 'Otabek', last: 'Mirzayev', phone: '902100001', subjects: ['IT'] }],
  courses: [
    { name: 'Web Development Starter', subject: 'IT', level: 'Starter', fee: 700000, startDate: '2026-05-01', endDate: null },
  ],
  students: [
    { first: 'Aziz', last: 'Toshmatov', phone: '936000001', guardian: 'Feruza Toshmatova', guardianPhone: '936100001' },
    { first: 'Nilufar', last: 'Abdullayeva', phone: '936000002', guardian: 'Sanjar Abdullayev', guardianPhone: '936100002' },
  ],
  discounts: [{ name: 'Referral bonus', type: 'percent' as const, value: 10 }],
  expenses: [
    { category: 'utilities' as const, description: 'Internet and electricity', amount: 900000, date: '2026-08-03' },
  ],
};

main().catch((error) => {
  console.error('Seed failed:', error);
  process.exit(1);
});
