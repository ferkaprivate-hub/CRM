import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { FindManyOptions, FindOptionsWhere } from 'typeorm';
import { addMonths, firstDayOfMonth, monthKeyOf } from '@edu/core';
import type { GroupMoneyDto, MonthKey, PaymentTotalsDto, StudentBalanceDto } from '@edu/contracts';
import { unrecordedFees } from '@edu/finance';
import { CrudService } from '../../common/services/crud.service';
import { contains, fullNameContains } from '../../common/services/list-search';
import { ClockService } from '../../common/services/clock.service';
import type { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { toNumber } from '../../database/transformers';
import { Course, Enrollment, Payment, Student } from '../../database/entities';
import { SettingsService } from '../settings/settings.service';
import { PaymentTimelineService } from '../finance/payment-timeline.service';
import { PaymentStopsService } from '../payment-stops/payment-stops.service';
import type { PaymentListQueryDto, PaymentSummaryQueryDto } from './dto/payment-query.dto';
import type { RecordPaymentDto } from './dto/record-payment.dto';
import { msg } from '../../common/i18n';

@Injectable()
export class PaymentsService extends CrudService<Payment> {
  private readonly students;
  private readonly courses;
  private readonly enrollments;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly timelines: PaymentTimelineService,
    private readonly settings: SettingsService,
    private readonly clock: ClockService,
    private readonly stops: PaymentStopsService,
  ) {
    super(repos, Payment, 'notFound.payment', [], ['billingMonth', 'amount', 'createdAt'], {
      column: 'billingMonth',
      dir: 'DESC',
    });
    this.students = repos.forEntity(Student);
    this.courses = repos.forEntity(Course);
    this.enrollments = repos.forEntity(Enrollment);
  }

  /** Newest first within a month. */
  protected override readonly thenBy = { createdAt: 'DESC' } as const;

  protected override buildWhere(query: PaginationQueryDto): FindOptionsWhere<Payment> | FindOptionsWhere<Payment>[] {
    const q = query as PaymentListQueryDto;
    const where: FindOptionsWhere<Payment> = {};
    if (q.studentId) where.studentId = q.studentId;
    if (q.courseId) where.courseId = q.courseId;
    if (q.status) where.status = q.status;
    if (q.paymentType) where.paymentType = q.paymentType;
    if (q.officeId) where.student = { officeId: q.officeId };
    if (!q.month) return where;
    const ofMonth = { ...where, billingMonth: firstDayOfMonth(q.month) };
    if (!q.withOneTime || q.paymentType === 'monthly') return ofMonth;
    if (q.paymentType === 'one_time') return where;
    return [
      { ...ofMonth, paymentType: 'monthly' },
      { ...where, paymentType: 'one_time' },
    ];
  }

  /** The student's name or the group's. */
  protected override searchWhere(pattern: string): FindOptionsWhere<Payment>[] {
    return [{ student: { firstName: fullNameContains(pattern) } }, { course: { name: contains(pattern) } }];
  }

  /** Records added up in the database, so the sums are the whole month's however long the list is. */
  async totals(filter: PaymentSummaryQueryDto): Promise<PaymentTotalsDto> {
    const query = this.repo
      .createQueryBuilder('p')
      .select('COUNT(*)', 'count')
      .addSelect('COALESCE(SUM(p.amount), 0)', 'billed')
      .addSelect('COALESCE(SUM(p.amount_paid), 0)', 'collected');
    if (filter.studentId) query.andWhere('p.student_id = :studentId', { studentId: filter.studentId });
    if (filter.courseId) query.andWhere('p.course_id = :courseId', { courseId: filter.courseId });
    if (filter.paymentType) query.andWhere('p.payment_type = :paymentType', { paymentType: filter.paymentType });
    if (filter.month) query.andWhere('p.billing_month = :month', { month: firstDayOfMonth(filter.month) });
    const row = await query.getRawOne<{ count: string; billed: string; collected: string }>();
    return { count: toNumber(row?.count), billed: toNumber(row?.billed), collected: toNumber(row?.collected) };
  }

  /**
   * A student's three sums, over every group and every one-time payment.
   *
   * Adding up payment rows said a student who had never paid owed nothing: a
   * month nobody has recorded has no row. `outstanding` is every month that is
   * late (`isLate`), which is exactly his line on Debtors → Total; `paid` is
   * everything he handed over, months ahead and groups he has left included;
   * and `billed` is what has fallen due plus what he paid ahead, so
   * billed = paid + outstanding + oneTimeLeft − overpaid.
   */
  async balance(studentId: string): Promise<StudentBalanceDto> {
    if (!(await this.students.findOneById(studentId))) throw new NotFoundException(msg('notFound.student'));
    const [rows, timelines] = await Promise.all([this.repo.find({ where: { studentId } }), this.timelines.build({ studentId })]);
    let paid = 0;
    let overpaid = 0;
    let oneTimeLeft = 0;
    for (const row of rows) {
      const left = Number(row.amount) - Number(row.amountPaid);
      paid += Number(row.amountPaid);
      if (left < 0) overpaid -= left;
      else if (row.paymentType === 'one_time') oneTimeLeft += left;
    }
    const outstanding = timelines.reduce((sum, t) => sum + t.balance.outstanding, 0);
    return {
      billed: paid + outstanding + oneTimeLeft - overpaid,
      paid,
      outstanding,
      overpaid,
      oneTimeLeft,
      lateMonths: timelines.reduce((n, t) => n + t.balance.lateMonths, 0),
    };
  }

  /**
   * A group's "Total expected": every student's fee for every month up to this
   * one, recorded or not (the owner's decision of 2026-12-19). A recorded
   * month counts once, as its record, and so does one of a student who has
   * left or one paid ahead, so collected never passes expected for those.
   */
  async groupMoney(courseId: string): Promise<GroupMoneyDto> {
    if (!(await this.courses.findOneById(courseId))) throw new NotFoundException(msg('notFound.group'));
    const [recorded, timelines] = await Promise.all([this.totals({ courseId }), this.timelines.build({ courseId })]);
    const to = this.clock.currentMonthKey();
    const unrecorded = timelines.reduce((sum, t) => sum + unrecordedFees(t.entries, { to }), 0);
    return { expected: recorded.billed + unrecorded, collected: recorded.collected };
  }

  protected override listRelations(): FindManyOptions<Payment>['relations'] {
    return { student: true, course: true };
  }

  /** Validated against the org's own vocabulary, not a hard-coded list. */
  private async assertPaymentMethod(method: string | null | undefined): Promise<void> {
    if (!method) return;
    const allowed = await this.settings.allowedPaymentMethods();
    if (!allowed.includes(method)) {
      throw new BadRequestException(
        msg('payment.methodNotAllowed', { method, allowed: allowed.join(', ') }),
      );
    }
  }

  /** Derive the row status from the two amounts, never trusting a client value. */
  private deriveStatus(
    amount: number,
    amountPaid: number,
    billingMonth: MonthKey,
    currentMonth: MonthKey,
  ): Payment['status'] {
    if (amountPaid >= amount && amount > 0) return 'paid';
    if (amountPaid > 0) return 'partial';
    return billingMonth < currentMonth ? 'overdue' : 'pending';
  }

  /**
   * Record a payment for one billing month, creating the row if it does not
   * exist yet.
   *
   * This is the endpoint that removes the `isVirtual` branch the Debtors page
   * used to carry. The client no longer decides insert-vs-update, and — more
   * importantly — no longer computes what a virtual month should cost. The
   * server asks the timeline engine, so a discounted month materialises at the
   * discounted figure instead of the full fee.
   *
   * Backed by the partial unique index on (student, course, billing_month) for
   * monthly rows, so two tabs racing produce one row and one 409.
   */
  async record(dto: RecordPaymentDto): Promise<Payment> {
    const monthKey = dto.billingMonth;
    const billingMonth = firstDayOfMonth(monthKey);
    // A payment of nothing only leaves an empty row behind.
    if (!(dto.amount > 0)) throw new BadRequestException(msg('payment.amountPositive'));

    const student = await this.students.findOneById(dto.studentId);
    if (!student) throw new NotFoundException(msg('notFound.student'));
    const course = await this.courses.findOneById(dto.courseId);
    if (!course) throw new NotFoundException(msg('notFound.group'));

    await this.assertPaymentMethod(dto.paymentMethod);

    const paymentType = dto.paymentType ?? 'monthly';
    await this.assertMonthAllowed(dto.studentId, course, monthKey, paymentType === 'monthly');
    const currentMonth = this.clock.currentMonthKey();

    // SELECT ... FOR UPDATE, not a plain read.
    //
    // Recording a payment is a read-modify-write on amount_paid. Without a row
    // lock, two concurrent calls both read the old value, both add their amount
    // to it, and the second write erases the first — the API returns 201 to
    // both while one of the payments simply vanishes. Money disappearing behind
    // a success response is the worst failure this endpoint can have.
    //
    // The lock serializes them: the second call blocks until the first commits,
    // then reads the updated figure and adds to it. Concurrent callers each get
    // 201 and the total is correct. (The interceptor has already opened the
    // transaction this lock lives in.)
    const existing =
      paymentType === 'monthly'
        ? await this.repo
            .createQueryBuilder('payment')
            .setLock('pessimistic_write')
            .andWhere('payment.student_id = :studentId', { studentId: dto.studentId })
            .andWhere('payment.course_id = :courseId', { courseId: dto.courseId })
            .andWhere('payment.billing_month = :billingMonth', { billingMonth })
            .andWhere('payment.payment_type = :paymentType', { paymentType })
            .getOne()
        : null;

    if (existing) {
      const amountPaid = Number(existing.amountPaid) + dto.amount;
      const amount = Number(existing.amount);
      if (amountPaid > amount) {
        throw new BadRequestException(
          msg('payment.exceedsOwed', {
            month: monthKey,
            outstanding: amount - Number(existing.amountPaid),
          }),
        );
      }
      await this.repo.update(existing.id, {
        amountPaid,
        status: this.deriveStatus(amount, amountPaid, monthKey, currentMonth),
        paymentMethod: dto.paymentMethod ?? existing.paymentMethod,
        paidAt: amountPaid >= amount ? new Date() : existing.paidAt,
        notes: dto.notes ?? existing.notes,
      } as Partial<Payment>);
      await this.letBack(existing);
      return this.findOne(existing.id);
    }

    // No row yet. Ask the engine what this month is actually worth, so the
    // discount that was only ever visible in the UI is applied to the bill.
    let amount = dto.amount;
    if (paymentType === 'monthly') {
      // A student who left a group billed by lessons, or left any group by a
      // move, still owes for the lessons up to the day they left, so that
      // month (and those before it) can still be paid.
      //
      // The rows are held FOR SHARE until this payment is saved. Moving the
      // student takes his enrolment FOR UPDATE, so the two never cross: a
      // month paid ahead here a moment before the move is moved with the rest,
      // and one paid a moment after finds him gone and is refused, never left
      // on a group he is no longer billed in.
      const spells = await this.enrollments
        .createQueryBuilder('e')
        .setLock('pessimistic_read')
        .andWhere('e.student_id = :studentId', { studentId: dto.studentId })
        .andWhere('e.course_id = :courseId', { courseId: dto.courseId })
        .getMany();
      const daily = await this.timelines.isDaily(course);
      const enrollment =
        spells.find((e) => e.status === 'active') ??
        spells.find((e) => e.endedOn !== null && (daily || e.endedByMove) && monthKeyOf(e.endedOn) >= monthKey);
      if (!enrollment) {
        throw new BadRequestException(msg('payment.notEnrolled'));
      }
      const month = await this.timelines.resolveMonth(dto.studentId, dto.courseId, monthKey);
      amount = month ? month.amount : Number(course.monthlyFee);
      if (dto.amount > amount) {
        throw new BadRequestException(
          msg('payment.exceedsBilled', { month: monthKey, amount, paid: dto.amount }),
        );
      }
    }

    const amountPaid = dto.amount;
    const created = await this.repo.save(
      this.repo.create({
        studentId: dto.studentId,
        courseId: dto.courseId,
        amount,
        amountPaid,
        billingMonth,
        dueDate: this.timelines.dueDateFor(monthKey),
        paymentType,
        paymentMethod: dto.paymentMethod ?? null,
        status: this.deriveStatus(amount, amountPaid, monthKey, currentMonth),
        paidAt: amountPaid >= amount ? new Date() : null,
        notes: dto.notes ?? null,
      }),
    );
    await this.letBack(created);
    return this.findOne(created.id);
  }

  /** A student stopped in this group for an unpaid fee is let back as soon as nothing is late (course centres). */
  private letBack({ studentId, courseId }: Pick<Payment, 'studentId' | 'courseId'>): Promise<void> {
    return this.stops.refresh({ studentId, courseId });
  }

  /** Settle an existing bill in full. */
  async markPaid(id: string, paymentMethod?: string): Promise<Payment> {
    const payment = await this.findOne(id);
    await this.assertPaymentMethod(paymentMethod);
    await this.repo.update(id, {
      amountPaid: Number(payment.amount),
      status: 'paid',
      paidAt: new Date(),
      paymentMethod: paymentMethod ?? payment.paymentMethod,
    } as Partial<Payment>);
    await this.letBack(payment);
    return this.findOne(id);
  }

  /**
   * Materialise real rows for every unbilled month up to `monthKey`.
   *
   * Built now, wired to the UI later: it is the escape hatch for the fact that
   * unpaid months are virtual and therefore cannot be SQL-paginated. Turning
   * them into rows makes the debtors query an ordinary indexed one.
   */
  async generateMonth(monthKey: MonthKey): Promise<{ created: number; skipped: number }> {
    if (monthKey > addMonths(this.clock.currentMonthKey(), 12)) {
      throw new BadRequestException(msg('payment.monthTooFar', { month: monthKey, from: '', to: addMonths(this.clock.currentMonthKey(), 12) }));
    }
    const timelines = await this.timelines.build({}, monthKey);
    let created = 0;
    let skipped = 0;

    for (const timeline of timelines) {
      const entry = timeline.entries.find((e) => e.monthKey === monthKey);
      if (!entry || entry.paymentId) {
        skipped++;
        continue;
      }
      await this.repo.save(
        this.repo.create({
          studentId: timeline.studentId,
          courseId: timeline.courseId,
          amount: entry.amount,
          amountPaid: 0,
          billingMonth: firstDayOfMonth(monthKey),
          dueDate: entry.dueDate ?? this.timelines.dueDateFor(monthKey),
          paymentType: 'monthly',
          status: monthKey < this.clock.currentMonthKey() ? 'overdue' : 'pending',
        }),
      );
      created++;
    }

    return { created, skipped };
  }

  /** Timelines for a student, a group, or one enrolment. */
  async timeline(filter: { studentId?: string; courseId?: string }) {
    return this.timelines.build(filter);
  }

  /**
   * The months a payment may be for (the owner's decision of 2026-11-26): from
   * the month the student started in the group, not after the group's end,
   * and at most 12 months ahead — paying in advance still works, a typo of
   * 1999 or 2099 does not.
   */
  private async assertMonthAllowed(studentId: string, course: Course, monthKey: MonthKey, monthly: boolean): Promise<void> {
    const latest = addMonths(this.clock.currentMonthKey(), 12);
    let earliest: MonthKey | null = null;
    if (monthly) {
      const spells = await this.enrollments.find({ where: { studentId, courseId: course.id } });
      if (spells.length) earliest = spells.map((e) => monthKeyOf(e.enrollmentDate)).sort()[0];
    }
    const groupEnd = course.endDate ? monthKeyOf(course.endDate) : null;
    const to = groupEnd && groupEnd < latest ? groupEnd : latest;
    if ((earliest && monthKey < earliest) || monthKey > to) {
      throw new BadRequestException(
        msg(earliest ? 'payment.monthOutOfRange' : 'payment.monthTooFar', { month: monthKey, from: earliest ?? '', to }),
      );
    }
  }

  /** Paid never above the bill, and the status follows the two amounts. */
  private settle(amount: number, amountPaid: number, monthKey: MonthKey, paidAt: Date | null): Partial<Payment> {
    if (amountPaid > amount) {
      throw new BadRequestException(msg('payment.paidOverAmount', { amount, paid: amountPaid }));
    }
    const status = this.deriveStatus(amount, amountPaid, monthKey, this.clock.currentMonthKey());
    return { status, paidAt: status === 'paid' ? (paidAt ?? new Date()) : null };
  }

  override async create(dto: Record<string, unknown>): Promise<Payment> {
    await this.assertPaymentMethod(dto.paymentMethod as string | undefined);
    const course = await this.courses.findOneById(dto.courseId as string);
    if (!course) throw new NotFoundException(msg('notFound.group'));
    const monthKey = String(dto.billingMonth).slice(0, 7);
    await this.assertMonthAllowed(dto.studentId as string, course, monthKey, dto.paymentType !== 'one_time');
    const amount = Number(dto.amount);
    const amountPaid = Number(dto.amountPaid ?? 0);
    const created = await super.create({
      ...dto,
      amountPaid,
      billingMonth: firstDayOfMonth(monthKey),
      ...this.settle(amount, amountPaid, monthKey, null),
    } as never);
    await this.letBack(created);
    return created;
  }

  /**
   * Editing a payment follows the recording rules (the owner's decision of
   * 2026-11-26): paid cannot exceed the amount, and the status is worked out
   * from the amounts, never chosen. A Kunlik recalculation may still leave a
   * month overpaid — it writes the row itself, not through here.
   */
  override async update(id: string, dto: Record<string, unknown>): Promise<Payment> {
    await this.assertPaymentMethod(dto.paymentMethod as string | undefined);
    const existing = await this.findOne(id);
    const amount = dto.amount !== undefined ? Number(dto.amount) : Number(existing.amount);
    const amountPaid = dto.amountPaid !== undefined ? Number(dto.amountPaid) : Number(existing.amountPaid);
    const touchesMoney = dto.amount !== undefined || dto.amountPaid !== undefined;
    const updated = await super.update(id, {
      ...dto,
      ...(touchesMoney ? this.settle(amount, amountPaid, monthKeyOf(existing.billingMonth), existing.paidAt) : {}),
    } as never);
    await this.letBack(updated);
    return updated;
  }

  /** The month goes back to what it costs now, which can be nothing. */
  override async remove(id: string): Promise<Payment> {
    const removed = await super.remove(id);
    await this.letBack(removed);
    return removed;
  }

  /** Convenience for callers that hold a `YYYY-MM-DD` billing month. */
  static monthKeyOfPayment(payment: Payment): MonthKey {
    return monthKeyOf(payment.billingMonth);
  }
}
