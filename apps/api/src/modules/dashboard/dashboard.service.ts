import { Injectable } from '@nestjs/common';
import { ClockService } from '../../common/services/clock.service';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { toNumber } from '../../database/transformers';
import { Course, Enrollment, Expense, Payment, Student, Teacher } from '../../database/entities';
import { DebtorsService } from '../debtors/debtors.service';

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
   * Counts and sums computed in the database.
   *
   * The old dashboard fetched six whole tables into the browser and reduced
   * them there, which grew linearly with the organization. These are aggregate
   * queries whose cost barely moves.
   *
   * Every raw scalar is passed through `toNumber`: entity transformers do NOT
   * apply to `getRawOne`, so a `SUM` over a numeric column arrives as a string
   * and `a + b` would concatenate. `SUM` over zero rows is also NULL, which is
   * why the coercion has to default rather than trust the driver.
   */
  async summary(officeId?: string) {
    const monthKey = this.clock.currentMonthKey();
    const monthStart = `${monthKey}-01`;

    const [
      studentCount,
      activeStudentCount,
      teacherCount,
      courseCount,
      activeCourseCount,
      collectedRow,
      billedRow,
      expenseRow,
      activeEnrollments,
      statusRows,
      debtors,
    ] = await Promise.all([
      this.students.count({ where: officeId ? { officeId } : {} }),
      this.students.count({ where: officeId ? { officeId, status: 'active' } : { status: 'active' } }),
      this.teachers.count({ where: { status: 'active' } }),
      this.courses.count({ where: officeId ? { officeId } : {} }),
      this.activeCourseCount(officeId),
      this.payments
        .createQueryBuilder('payment')
        .select('COALESCE(SUM(payment.amount_paid), 0)', 'total')
        .andWhere('payment.billing_month = :monthStart', { monthStart })
        .andWhere(
          officeId
            ? 'payment.student_id IN (SELECT id FROM students WHERE office_id = :officeId)'
            : '1 = 1',
          { officeId },
        )
        .getRawOne<{ total: string }>(),
      this.payments
        .createQueryBuilder('payment')
        .select('COALESCE(SUM(payment.amount), 0)', 'total')
        .andWhere('payment.billing_month = :monthStart', { monthStart })
        .andWhere(
          officeId
            ? 'payment.student_id IN (SELECT id FROM students WHERE office_id = :officeId)'
            : '1 = 1',
          { officeId },
        )
        .getRawOne<{ total: string }>(),
      this.expenses
        .createQueryBuilder('expense')
        .select('COALESCE(SUM(expense.amount), 0)', 'total')
        .andWhere("date_trunc('month', expense.expense_date) = :monthStart::date", { monthStart })
        .getRawOne<{ total: string }>(),
      this.enrollments.count({ where: { status: 'active' } }),
      this.payments
        .createQueryBuilder('payment')
        .select('payment.status', 'status')
        .addSelect('COUNT(*)', 'count')
        .groupBy('payment.status')
        .getRawMany<{ status: string; count: string }>(),
      this.debtors.find({ month: monthKey, pageSize: 1 }),
    ]);

    // "Overdue" is what Debtors shows as overdue — any month still owed after
    // its due date — not the rows whose saved status says so: a partly paid
    // month keeps "partial" when its due date passes, so the card used to say
    // nothing was overdue while Debtors listed dozens (the owner's decision of
    // 2026-11-26).
    const today = this.clock.today();
    const arrears = await this.debtors.find({ mode: 'total', pageSize: 1_000_000 });
    const overdueRows = arrears.items
      .flatMap((s) => s.rows)
      .filter((r) => r.dueDate !== null && r.dueDate < today)
      .sort((a, b) => (a.dueDate as string).localeCompare(b.dueDate as string) || b.owed - a.owed);

    const collected = toNumber(collectedRow?.total);
    const billed = toNumber(billedRow?.total);
    const expenses = toNumber(expenseRow?.total);

    const byStatus = new Map(statusRows.map((r) => [r.status, toNumber(r.count)]));

    return {
      monthKey,
      students: { total: studentCount, active: activeStudentCount },
      enrollments: { active: activeEnrollments },
      payments: {
        overdue: overdueRows.length,
        overdueItems: overdueRows.slice(0, 5),
        pending: (byStatus.get('pending') ?? 0) + (byStatus.get('partial') ?? 0),
      },
      teachers: { active: teacherCount },
      courses: { total: courseCount, active: activeCourseCount },
      finance: {
        billedThisMonth: billed,
        collectedThisMonth: collected,
        expensesThisMonth: expenses,
        netThisMonth: collected - expenses,
        outstanding: debtors.summary.totalOwed,
        debtorCount: debtors.summary.students,
      },
    };
  }

  /** Collected vs. spent for the last `months` months, for the trend chart. */
  async revenueTrend(months = 6) {
    const rows = await this.payments
      .createQueryBuilder('payment')
      .select("to_char(payment.billing_month, 'YYYY-MM')", 'month')
      .addSelect('COALESCE(SUM(payment.amount_paid), 0)', 'collected')
      .addSelect('COALESCE(SUM(payment.amount), 0)', 'billed')
      .groupBy('month')
      .orderBy('month', 'DESC')
      .limit(months)
      .getRawMany<{ month: string; collected: string; billed: string }>();

    return rows
      .map((r) => ({
        monthKey: r.month,
        collected: toNumber(r.collected),
        billed: toNumber(r.billed),
      }))
      .reverse();
  }
}
