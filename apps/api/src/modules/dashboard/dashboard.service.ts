import { Injectable } from '@nestjs/common';
import { ClockService } from '../../common/services/clock.service';
import { TenantContext } from '../../common/tenant/tenant-context';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { toNumber } from '../../database/transformers';
import { Course, Expense, Payment, Student, Teacher } from '../../database/entities';
import { DebtorsService } from '../debtors/debtors.service';

@Injectable()
export class DashboardService {
  private readonly students;
  private readonly teachers;
  private readonly courses;
  private readonly payments;
  private readonly expenses;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly debtors: DebtorsService,
    private readonly clock: ClockService,
    private readonly tenant: TenantContext,
  ) {
    this.students = repos.forEntity(Student);
    this.teachers = repos.forEntity(Teacher);
    this.courses = repos.forEntity(Course);
    this.payments = repos.forEntity(Payment);
    this.expenses = repos.forEntity(Expense);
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
  async summary() {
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
      debtors,
    ] = await Promise.all([
      this.students.count(),
      this.students.count({ where: { status: 'active' } }),
      this.teachers.count({ where: { status: 'active' } }),
      this.courses.count(),
      this.courses.count({ where: { isActive: true } }),
      this.payments
        .createQueryBuilder('payment')
        .select('COALESCE(SUM(payment.amount_paid), 0)', 'total')
        .andWhere('payment.billing_month = :monthStart', { monthStart })
        .getRawOne<{ total: string }>(),
      this.payments
        .createQueryBuilder('payment')
        .select('COALESCE(SUM(payment.amount), 0)', 'total')
        .andWhere('payment.billing_month = :monthStart', { monthStart })
        .getRawOne<{ total: string }>(),
      this.expenses
        .createQueryBuilder('expense')
        .select('COALESCE(SUM(expense.amount), 0)', 'total')
        .andWhere("date_trunc('month', expense.expense_date) = :monthStart::date", { monthStart })
        .getRawOne<{ total: string }>(),
      this.debtors.find({ month: monthKey, pageSize: 1 }),
    ]);

    const collected = toNumber(collectedRow?.total);
    const billed = toNumber(billedRow?.total);
    const expenses = toNumber(expenseRow?.total);

    return {
      monthKey,
      students: { total: studentCount, active: activeStudentCount },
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
