import 'reflect-metadata';
import { config as loadDotenv } from 'dotenv';
import { hash } from '@node-rs/argon2';
import type { DataSource } from 'typeorm';
import { addMonths, currentDate, firstDayOfMonth, monthKeyOf, normalizePhone } from '@edu/core';
import type { AttendanceStatus, SalaryAdjustmentKind, SalaryType, Weekday } from '@edu/contracts';
import { AppDataSource } from '../data-source';
import { defaultRoles } from '../../modules/roles/default-roles';
import { slotDates } from '../../modules/schedules/lesson-dates';
import {
  Admin,
  AttendanceCheck,
  Course,
  CourseAttendance,
  CourseLesson,
  CourseSchedule,
  CourseSession,
  Discount,
  Enrollment,
  Expense,
  Office,
  Organization,
  Role,
  SalaryAdjustment,
  SalaryPayout,
  SalaryTariff,
  SalaryTariffRate,
  Settings,
  Student,
  Teacher,
  TeacherSalaryTerm,
  TeacherWorkPeriod,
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

    const users = await ds.getRepository(User).save(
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

    const salaries = await seedSalaries(ds, { organizationId, spec, teachers, courses, enrollments, directorId: users[0].id });

    console.log(
      `  ${org.name}: ${offices.length} office(s), ${spec.staff.length} staff, ` +
        `${teachers.length} teacher(s), ${courses.length} group(s), ` +
        `${students.length} student(s), ${enrollments.length} enrollment(s), ` +
        `${salaries.lessons} lesson(s) with attendance, ${salaries.tariffs} salary tariff(s), ${salaries.payouts} payout(s), ${salaries.adjustments} KPI or penalties`,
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
    // On a fixed monthly salary, started mid-way through last month (15/30).
    { first: 'Kamila', last: 'Usmonova', phone: '901100003', subjects: ['English'], startsMidLastMonth: true },
  ],
  courses: [
    { name: 'English B1 Morning', subject: 'English', level: 'Intermediate', fee: 450000, startDate: '2026-03-01', endDate: null, days: [1, 3, 5], time: ['09:00', '10:30'] },
    { name: 'Mathematics Foundation', subject: 'Mathematics', level: 'Beginner', fee: 380000, startDate: '2026-03-01', endDate: null, days: [2, 4], time: ['14:00', '15:30'] },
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
  // Salaries: one tariff of each type; teacher i is put on tariffs[terms[i]]
  // from last month. Sardor takes one of Dilnoza's lessons (a substitute).
  tariffs: [
    { type: 'per_student' as SalaryType, name: 'Standard', amount: 25000 },
    { type: 'per_lesson' as SalaryType, name: 'Standard', amount: 80000 },
    { type: 'monthly' as SalaryType, name: 'Full-time', amount: 4000000 },
  ],
  terms: [0, 1, 2],
  substitute: 1,
  payouts: [
    { teacher: 0, amount: 400000, method: 'cash', notes: 'Avans' },
    { teacher: 1, amount: 100000, method: 'card', notes: null, cancelReason: 'Entered twice' },
  ],
  // KPI and penalties for last month; `skipped` is for the teacher's lesson whose attendance was taken a day late.
  adjustments: [
    { teacher: 0, kind: 'kpi' as SalaryAdjustmentKind, amount: 300000, reason: 'Best exam results of the month', skipped: false },
    { teacher: 0, kind: 'penalty' as SalaryAdjustmentKind, amount: 50000, reason: 'Attendance not taken by 21:00', skipped: true },
    { teacher: 1, kind: 'penalty' as SalaryAdjustmentKind, amount: 70000, reason: 'Late for a lesson', skipped: false, cancelReason: 'Given to the wrong teacher' },
  ],
};

const SPEC_B = {
  paymentMethods: ['cash', 'transfer'],
  levels: ['Starter', 'Pro'],
  subjects: ['IT', 'Design'],
  offices: ['Nova Main Campus'],
  enrollFrom: '2026-05-01',
  staff: [{ phone: '902000001', fullName: 'Kamola Saidova', position: 'Founder' }],
  teachers: [
    { first: 'Otabek', last: 'Mirzayev', phone: '902100001', subjects: ['IT'] },
    { first: 'Rustam', last: 'Ismoilov', phone: '902100002', subjects: ['Design'] },
  ],
  courses: [
    { name: 'Web Development Starter', subject: 'IT', level: 'Starter', fee: 700000, startDate: '2026-05-01', endDate: null, days: [2, 4, 6], time: ['16:00', '18:00'] },
  ],
  students: [
    { first: 'Aziz', last: 'Toshmatov', phone: '936000001', guardian: 'Feruza Toshmatova', guardianPhone: '936100001' },
    { first: 'Nilufar', last: 'Abdullayeva', phone: '936000002', guardian: 'Sanjar Abdullayev', guardianPhone: '936100002' },
  ],
  discounts: [{ name: 'Referral bonus', type: 'percent' as const, value: 10 }],
  expenses: [
    { category: 'utilities' as const, description: 'Internet and electricity', amount: 900000, date: '2026-08-03' },
  ],
  tariffs: [
    { type: 'per_lesson' as SalaryType, name: 'Base', amount: 120000 },
    { type: 'per_student' as SalaryType, name: 'Per head', amount: 30000 },
    { type: 'monthly' as SalaryType, name: 'Manager', amount: 5000000 },
  ],
  terms: [0, 1],
  substitute: 1,
  payouts: [{ teacher: 0, amount: 1000000, method: 'transfer', notes: null }],
  adjustments: [
    { teacher: 0, kind: 'kpi' as SalaryAdjustmentKind, amount: 450000, reason: 'Brought five new students', skipped: false },
    { teacher: 0, kind: 'penalty' as SalaryAdjustmentKind, amount: 80000, reason: 'Attendance not taken by 21:00', skipped: true },
  ],
};

type Spec = typeof SPEC_A | typeof SPEC_B;

/** A register that looks real: most came, some late, absent or excused. */
function markFor(lessonIndex: number, studentIndex: number): AttendanceStatus {
  const n = (lessonIndex * 3 + studentIndex) % 9;
  return n === 0 ? 'absent' : n === 4 ? 'late' : n === 7 ? 'excused' : 'present';
}

/**
 * Group schedules, last month's and this month's lessons with attendance, a
 * substitute lesson, work periods, one salary tariff of each type, every
 * teacher's tariff from last month, payouts (one cancelled in A), each past
 * lesson's 21:00 close, and last month's KPI and penalties.
 *
 * Dates follow today (`APP_TIMEZONE`), so the Salaries page always has a
 * finished month and a running one. Tariffs and terms are backdated to last
 * month here only — through the API a tariff applies from the month it is set.
 * The latest past lesson of each group this month is left without attendance,
 * so the page shows a lesson that is not counted; each group's second lesson
 * last month was taken a day late, so it shows as skipped and filled in later.
 */
async function seedSalaries(
  ds: DataSource,
  ctx: {
    organizationId: string;
    spec: Spec;
    teachers: Teacher[];
    courses: Course[];
    enrollments: Enrollment[];
    directorId: string;
  },
): Promise<{ lessons: number; tariffs: number; payouts: number; adjustments: number }> {
  const { organizationId, spec, teachers, courses, enrollments, directorId } = ctx;
  const today = currentDate(process.env.APP_TIMEZONE ?? 'Asia/Tashkent');
  const thisMonth = monthKeyOf(today);
  const lastMonth = addMonths(thisMonth, -1);
  const from = firstDayOfMonth(lastMonth);
  const by = { type: 'user' as const, id: directorId };

  await ds.getRepository(TeacherWorkPeriod).save(
    teachers.map((t, i) =>
      ds.getRepository(TeacherWorkPeriod).create({
        organizationId,
        teacherId: t.id,
        startedOn: 'startsMidLastMonth' in spec.teachers[i] ? `${lastMonth}-16` : spec.enrollFrom,
        endedOn: null,
      }),
    ),
  );

  let lessonCount = 0;
  const marked: { teacherId: string; date: string; came: number }[] = [];
  const skipped: { check: AttendanceCheck; courseName: string }[] = [];
  for (const [i, course] of courses.entries()) {
    const plan = spec.courses[i];
    const schedule = await ds.getRepository(CourseSchedule).save(
      ds.getRepository(CourseSchedule).create({
        organizationId,
        courseId: course.id,
        teacherId: course.teacherId,
        startDate: plan.startDate,
        endDate: null,
        color: i,
      }),
    );
    // Made "back then", so a past lesson nobody marked reads as not taken
    // rather than as dated before its schedule existed.
    await ds.query('UPDATE course_schedules SET created_at = $1::date WHERE id = $2', [plan.startDate, schedule.id]);
    const sessions = await ds.getRepository(CourseSession).save(
      plan.days.map((day) =>
        ds.getRepository(CourseSession).create({
          organizationId,
          courseId: course.id,
          scheduleId: schedule.id,
          dayOfWeek: day as Weekday,
          startTime: plan.time[0],
          endTime: plan.time[1],
          roomId: null,
        }),
      ),
    );

    const members = enrollments.filter((e) => e.courseId === course.id).map((e) => e.studentId);
    const past = sessions
      .flatMap((session) => slotDates(session.dayOfWeek, from, today).filter((d) => d < today).map((date) => ({ session, date })))
      .sort((a, b) => a.date.localeCompare(b.date));
    const unmarked = [...past].reverse().find((l) => monthKeyOf(l.date) === thisMonth) ?? null;
    const toMark = past.filter((l) => l !== unmarked);
    const substitute = i === 0 ? (toMark[toMark.length - 1] ?? null) : null;

    // Every past lesson as its day's 21:00 close left it.
    const late = past[1] ?? null;
    const checks = await ds.getRepository(AttendanceCheck).save(
      past.map((l) => {
        const teacherId = substitute === l ? teachers[spec.substitute].id : course.teacherId;
        const teacher = teachers.find((t) => t.id === teacherId);
        return ds.getRepository(AttendanceCheck).create({
          organizationId,
          courseId: course.id,
          sessionId: l.session.id,
          originalDate: l.date,
          date: l.date,
          startTime: l.session.startTime,
          endTime: l.session.endTime,
          teacherId,
          teacherName: teacher ? `${teacher.firstName} ${teacher.lastName}` : null,
          onTime: l !== unmarked && l !== late,
          filledAt: l === late ? new Date(Date.parse(`${l.date}T05:00:00Z`) + 86_400_000) : null,
          filledByType: l === late ? by.type : null,
          filledById: l === late ? by.id : null,
        });
      }),
    );
    skipped.push(...checks.filter((c) => !c.onTime).map((check) => ({ check, courseName: course.name })));

    for (const [n, { session, date }] of toMark.entries()) {
      const teacherId = substitute && substitute.date === date ? teachers[spec.substitute].id : course.teacherId;
      const lesson = await ds.getRepository(CourseLesson).save(
        ds.getRepository(CourseLesson).create({
          organizationId,
          courseId: course.id,
          scheduleId: schedule.id,
          sessionId: session.id,
          originalDate: date,
          date,
          startTime: session.startTime,
          endTime: session.endTime,
          roomId: null,
          teacherId,
          movedAt: null,
          attendanceCompletedAt: new Date(`${date}T12:00:00Z`),
          attendanceCompletedByType: by.type,
          attendanceCompletedById: by.id,
        }),
      );
      const marks = members.map((studentId, s) => {
        const status = markFor(n, s);
        return ds.getRepository(CourseAttendance).create({
          organizationId,
          lessonId: lesson.id,
          studentId,
          status,
          reason: null,
          charged: status === 'absent' ? true : status === 'excused' ? false : null,
          recordedByType: by.type,
          recordedById: by.id,
        });
      });
      await ds.getRepository(CourseAttendance).save(marks);
      if (teacherId) marked.push({ teacherId, date, came: marks.filter((m) => m.status === 'present' || m.status === 'late').length });
      lessonCount++;
    }
  }

  const tariffs = await ds.getRepository(SalaryTariff).save(
    spec.tariffs.map((t) => ds.getRepository(SalaryTariff).create({ organizationId, type: t.type, name: t.name, archivedAt: null })),
  );
  await ds.getRepository(SalaryTariffRate).save(
    spec.tariffs.map((t, i) =>
      ds.getRepository(SalaryTariffRate).create({ organizationId, tariffId: tariffs[i].id, fromMonth: from, amount: t.amount }),
    ),
  );
  await ds.getRepository(TeacherSalaryTerm).save(
    spec.terms.map((tariffIndex, i) =>
      ds.getRepository(TeacherSalaryTerm).create({
        organizationId,
        teacherId: teachers[i].id,
        fromMonth: from,
        tariffId: tariffs[tariffIndex].id,
        setByType: by.type,
        setById: by.id,
      }),
    ),
  );

  // Last month's payouts, kept within what the month is worth.
  for (const p of spec.payouts) {
    const teacherId = teachers[p.teacher].id;
    const tariff = spec.tariffs[spec.terms[p.teacher]];
    const lessons = marked.filter((m) => m.teacherId === teacherId && monthKeyOf(m.date) === lastMonth);
    const worth =
      tariff.type === 'per_lesson'
        ? tariff.amount * lessons.length
        : tariff.type === 'per_student'
          ? tariff.amount * lessons.reduce((sum, m) => sum + m.came, 0)
          : tariff.amount;
    const amount = Math.min(p.amount, worth);
    if (amount <= 0) continue;
    const cancelReason = 'cancelReason' in p ? p.cancelReason : null;
    await ds.getRepository(SalaryPayout).save(
      ds.getRepository(SalaryPayout).create({
        organizationId,
        teacherId,
        month: from,
        amount,
        paidOn: `${thisMonth}-01`,
        paymentMethod: p.method,
        notes: p.notes,
        recordedByType: by.type,
        recordedById: by.id,
        cancelledAt: cancelReason ? new Date() : null,
        cancelledByType: cancelReason ? by.type : null,
        cancelledById: cancelReason ? by.id : null,
        cancelReason,
      }),
    );
  }

  for (const a of spec.adjustments) {
    const teacherId = teachers[a.teacher].id;
    const lesson = a.skipped ? skipped.find((s) => s.check.teacherId === teacherId && monthKeyOf(s.check.date) === lastMonth) : undefined;
    const cancelReason = 'cancelReason' in a ? a.cancelReason : null;
    await ds.getRepository(SalaryAdjustment).save(
      ds.getRepository(SalaryAdjustment).create({
        organizationId,
        teacherId,
        month: from,
        kind: a.kind,
        amount: a.amount,
        reason: a.reason,
        checkId: lesson?.check.id ?? null,
        lessonDate: lesson?.check.date ?? null,
        lessonStartTime: lesson?.check.startTime ?? null,
        lessonEndTime: lesson?.check.endTime ?? null,
        lessonCourseName: lesson?.courseName ?? null,
        givenByType: by.type,
        givenById: by.id,
        cancelledAt: cancelReason ? new Date() : null,
        cancelledByType: cancelReason ? by.type : null,
        cancelledById: cancelReason ? by.id : null,
        cancelReason,
      }),
    );
  }

  return { lessons: lessonCount, tariffs: tariffs.length, payouts: spec.payouts.length, adjustments: spec.adjustments.length };
}

main().catch((error) => {
  console.error('Seed failed:', error);
  process.exit(1);
});
