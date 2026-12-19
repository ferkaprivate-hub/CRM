import { Injectable } from '@nestjs/common';
import type { DashboardSummaryDto } from '@edu/contracts';
import { unrecordedFees } from '@edu/finance';
import { ClockService } from '../../common/services/clock.service';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { toNumber } from '../../database/transformers';
import { Course, Enrollment, Expense, Payment, Student, Teacher } from '../../database/entities';
import { DebtorsService } from '../debtors/debtors.service';
import { PaymentTimelineService } from '../finance/payment-timeline.service';

/** A payment counts for its student's own branch, wherever the group is. */
const OF_BRANCH = 'payment.student_id IN (SELECT id FROM students WHERE office_id = :officeId)';

@Injectable()
export class DashboardService {
  private readonly students;
  private readonly teachers;
  private readonly courses;
  private readonly payments;
  private readonly expenses;
  private readonly enrollments;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly debtors: DebtorsService,
    private readonly timelines: PaymentTimelineService,
    private readonly clock: ClockService,
  ) {
    this.students = repos.forEntity(Student);
    this.teachers = repos.forEntity(Teacher);
    this.courses = repos.forEntity(Course);
    this.payments = repos.forEntity(Payment);
    this.expenses = repos.forEntity(Expense);
    this.enrollments = repos.forEntity(Enrollment);
  }

  /**
   * A group is running between its start date and its end: the end of its
   * classes' school year at a private school, its last schedule's end at a
   * course centre. Nobody switches one on or off by hand.
   */
  private activeCourseCount(officeId?: string): Promise<number> {
    const today = this.clock.today();
    const query = this.courses
      .createQueryBuilder('course')
      .andWhere('(course.start_date IS NULL OR course.start_date <= :today)', { today })
      .andWhere('(course.end_date IS NULL OR course.end_date >= :today)', { today });
    if (officeId) query.andWhere('course.office_id = :officeId', { officeId });
    return query.getCount();
  }

  /**
   * Teachers who work here now. With a branch chosen: those who teach one of
   * its running groups, by the group itself or by a schedule that has not ended.
   */
  private activeTeacherCount(officeId?: string): Promise<number> {
    if (!officeId) return this.teachers.count({ where: { status: 'active' } });
    return this.teachers
      .createQueryBuilder('teacher')
      .andWhere("teacher.status = 'active'")
      .andWhere(
        `EXISTS (
          SELECT 1 FROM courses c
           WHERE c.organization_id = teacher.organization_id
             AND c.office_id = :officeId
             AND (c.start_date IS NULL OR c.start_date <= :today)
             AND (c.end_date IS NULL OR c.end_date >= :today)
             AND (c.teacher_id = teacher.id OR EXISTS (
               SELECT 1 FROM course_schedules s
                WHERE s.course_id = c.id AND s.teacher_id = teacher.id
                  AND (s.end_date IS NULL OR s.end_date >= :today)))
        )`,
        { officeId, today: this.clock.today() },
      )
      .getCount();
  }

  /**
   * Counts and sums computed in the database, and what months cost from the
   * timeline engine, which is the only thing that knows.
   *
   * With a branch chosen every number is that branch's: the student's own
   * branch for students, enrolments and money, the group's for groups, the
   * expense's for expenses (the owner's decision of 2026-12-19). What has no
   * branch counts only for all offices together, so the branches and "no
   * branch" always add up to the whole.
   *
   * Every raw scalar is passed through `toNumber`: entity transformers do NOT
   * apply to `getRawOne`, so a `SUM` over a numeric column arrives as a string
   * and `a + b` would concatenate. `SUM` over zero rows is also NULL, which is
   * why the coercion has to default rather than trust the driver.
   */
  async summary(officeId?: string): Promise<DashboardSummaryDto> {
    const monthKey = this.clock.currentMonthKey();
    const monthStart = `${monthKey}-01`;

    const recorded = this.payments
      .createQueryBuilder('payment')
      .select('COALESCE(SUM(payment.amount), 0)', 'billed')
      .addSelect('COALESCE(SUM(payment.amount_paid), 0)', 'collected')
      .andWhere('payment.billing_month = :monthStart', { monthStart });
    const unsettled = this.payments
      .createQueryBuilder('payment')
      .andWhere("payment.status IN ('pending', 'partial')");
    if (officeId) for (const query of [recorded, unsettled]) query.andWhere(OF_BRANCH, { officeId });

    const spent = this.expenses
      .createQueryBuilder('expense')
      .select(officeId ? 'COALESCE(SUM(expense.amount) FILTER (WHERE expense.office_id = :officeId), 0)' : 'COALESCE(SUM(expense.amount), 0)', 'total')
      .addSelect('COALESCE(SUM(expense.amount) FILTER (WHERE expense.office_id IS NULL), 0)', 'withoutOffice')
      .andWhere("date_trunc('month', expense.expense_date) = :monthStart::date", { monthStart });
    if (officeId) spent.setParameter('officeId', officeId);

    const [
      studentCount,
      activeStudentCount,
      teacherCount,
      courseCount,
      activeCourseCount,
      activeEnrollments,
      pending,
      recordedRow,
      spentRow,
      timelines,
    ] = await Promise.all([
      this.students.count({ where: officeId ? { officeId } : {} }),
      this.students.count({ where: officeId ? { officeId, status: 'active' } : { status: 'active' } }),
      this.activeTeacherCount(officeId),
      this.courses.count({ where: officeId ? { officeId } : {} }),
      this.activeCourseCount(officeId),
      this.enrollments.count({ where: { status: 'active', ...(officeId ? { student: { officeId } } : {}) } }),
      unsettled.getCount(),
      recorded.getRawOne<{ billed: string; collected: string }>(),
      spent.getRawOne<{ total: string; withoutOffice: string }>(),
      this.timelines.build({ officeId }, monthKey),
    ]);

    // Debtors counts both, over the same timelines. "Overdue" is what it shows
    // as overdue — any month still owed after its due date — not the rows whose
    // saved status says so: a partly paid month keeps "partial" when its due
    // date passes, so the card used to say nothing was overdue while Debtors
    // listed dozens (the owner's decision of 2026-11-26).
    const today = this.clock.today();
    const debtors = await this.debtors.find({ month: monthKey, pageSize: 1, timelines });
    const arrears = await this.debtors.find({ mode: 'total', pageSize: 1_000_000, timelines });
    const overdueRows = arrears.items
      .flatMap((s) => s.rows)
      .filter((r) => r.dueDate !== null && r.dueDate < today)
      .sort((a, b) => (a.dueDate as string).localeCompare(b.dueDate as string) || b.owed - a.owed);

    const billed = toNumber(recordedRow?.billed);
    const collected = toNumber(recordedRow?.collected);
    const expenses = toNumber(spentRow?.total);
    // "Expected" is every student's fee this month (the owner's decision of
    // 2026-12-19): the records as they are — one of somebody who has left and a
    // one-time payment included — plus what the months nobody has recorded yet
    // cost by the timeline. It used to be the records alone.
    const unrecorded = timelines.reduce(
      (sum, t) => sum + unrecordedFees(t.entries, { from: monthKey, to: monthKey }),
      0,
    );

    return {
      monthKey,
      students: { total: studentCount, active: activeStudentCount },
      enrollments: { active: activeEnrollments },
      payments: { overdue: overdueRows.length, overdueItems: overdueRows.slice(0, 5), pending },
      teachers: { active: teacherCount },
      courses: { total: courseCount, active: activeCourseCount },
      finance: {
        billedThisMonth: billed,
        expectedThisMonth: billed + unrecorded,
        collectedThisMonth: collected,
        expensesThisMonth: expenses,
        expensesWithoutOffice: officeId ? toNumber(spentRow?.withoutOffice) : 0,
        netThisMonth: collected - expenses,
        outstanding: debtors.summary.totalOwed,
        debtorCount: debtors.summary.students,
      },
    };
  }

  /**
   * Recorded payments by billing month, for the last `months` months that have
   * any: what was collected, and what those records bill. `billed` is the
   * records alone, not "expected" — no screen shows it now.
   */
  async revenueTrend(months = 6, officeId?: string) {
    const query = this.payments
      .createQueryBuilder('payment')
      .select("to_char(payment.billing_month, 'YYYY-MM')", 'month')
      .addSelect('COALESCE(SUM(payment.amount_paid), 0)', 'collected')
      .addSelect('COALESCE(SUM(payment.amount), 0)', 'billed')
      .groupBy('month')
      .orderBy('month', 'DESC')
      .limit(months);
    if (officeId) query.andWhere(OF_BRANCH, { officeId });
    const rows = await query.getRawMany<{ month: string; collected: string; billed: string }>();

    return rows
      .map((r) => ({
        monthKey: r.month,
        collected: toNumber(r.collected),
        billed: toNumber(r.billed),
      }))
      .reverse();
  }
}
