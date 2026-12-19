import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { addMonths, firstDayOfMonth, monthKeyOf, monthRange } from '@edu/core';
import {
  type MonthCharge,
  type MovePlan,
  planMove,
  type TimelineEnrollment,
} from '@edu/finance';
import type {
  DateOnly,
  MonthKey,
  MoveLessonsDto,
  MoveStudentPreviewDto,
  MoveStudentResultDto,
} from '@edu/contracts';
import { msg } from '../../common/i18n';
import { toEnrollmentDto } from '../../common/serializers';
import { ClockService } from '../../common/services/clock.service';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import {
  Course,
  CourseAttendance,
  Enrollment,
  Payment,
  Student,
  StudentDiscount,
} from '../../database/entities';
import { PaymentTimelineService } from '../finance/payment-timeline.service';
import { TimelineInputLoader } from '../finance/timeline-input.loader';
import { PaymentStopsService } from '../payment-stops/payment-stops.service';
import { addDays } from '../school/school.dates';
import { dottedDate } from '../schedules/lesson-dates';
import { ScheduleClashService } from '../schedules/schedule-clash.service';
import type { MoveStudentDto } from './dto/move-student.dto';
import { lockEnrolment } from './enrollment-lock';

/** Everything a move works out before it writes anything; the preview is this without the writes. */
interface Prepared {
  old: Enrollment;
  student: Student;
  from: Course;
  to: Course;
  lastDay: DateOnly;
  startDate: DateOnly;
  month: MonthKey;
  firstMonth: MonthKey;
  newEnrollment: TimelineEnrollment;
  /** The discounts that come along, as rows for the new group, not yet saved. */
  carried: StudentDiscount[];
  oldCharge: MonthCharge;
  newCharge: MonthCharge;
  oldRows: Payment[];
  newRows: Map<MonthKey, Payment>;
  /** What each of the new group's months is billed at: a row's own amount (Kunlik: what it costs now), else its cost. */
  billedAt: Map<MonthKey, number>;
  plan: MovePlan;
}

const lessons = (charge: MonthCharge): MoveLessonsDto | null =>
  charge.lessons ? { counted: charge.lessons.charged, total: charge.lessons.total } : null;

const monthOfRow = (p: Payment): MonthKey => monthKeyOf(p.billingMonth);

/**
 * Moving a student to another group at a course centre, with his money (the
 * owner's decisions of 2026-12-17, work item #23; design:
 * `board/designs/move-student.md`).
 *
 * The old enrolment ends on his last day, a new one starts the next day (or
 * when the new group starts), and `planMove` in `@edu/finance` says where every
 * so'm he paid for the month of the move and the months after goes. The month
 * of the move is split by lessons in both groups (`chargeForMonth` with
 * `endedByMove` / `startedByMove`); older months stay as they are, owed or not.
 *
 * One transaction (the request's), in the lock order of **Payment stops**: the
 * clash lock (so no register is saved for him meanwhile), his enrolment, his
 * place in the new group (`lockEnrolment`), the two groups' payment rows, then
 * the payment stops.
 */
@Injectable()
export class MoveStudentService {
  private readonly enrollments;
  private readonly courses;
  private readonly students;
  private readonly studentDiscounts;
  private readonly payments;
  private readonly marks;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly clock: ClockService,
    private readonly timelines: PaymentTimelineService,
    private readonly loader: TimelineInputLoader,
    private readonly stops: PaymentStopsService,
    private readonly clash: ScheduleClashService,
  ) {
    this.enrollments = repos.forEntity(Enrollment);
    this.courses = repos.forEntity(Course);
    this.students = repos.forEntity(Student);
    this.studentDiscounts = repos.forEntity(StudentDiscount);
    this.payments = repos.forEntity(Payment);
    this.marks = repos.forEntity(CourseAttendance);
  }

  /** The sums the window shows. Changes nothing and takes no locks. */
  async preview(enrollmentId: string, dto: MoveStudentDto): Promise<MoveStudentPreviewDto> {
    return this.toPreview(await this.prepare(enrollmentId, dto, false));
  }

  async move(enrollmentId: string, dto: MoveStudentDto): Promise<MoveStudentResultDto> {
    await this.clash.lock();
    const p = await this.prepare(enrollmentId, dto, true);
    const { old, plan } = p;
    const current = this.clock.currentMonthKey();

    // The two enrolments.
    await this.enrollments.update(old.id, {
      status: 'withdrawn',
      endedOn: p.lastDay,
      endedByMove: true,
      movedToCourseId: p.to.id,
      stopsForgivenMonth: null,
    });
    const created = await this.enrollments.save(
      this.enrollments.create({
        studentId: old.studentId,
        courseId: p.to.id,
        enrollmentDate: p.startDate,
        status: 'active',
        individualMonthlyFee: p.newEnrollment.individualMonthlyFee === null ? null : Number(p.newEnrollment.individualMonthlyFee),
        startedByMove: true,
      }),
    );
    if (p.carried.length) await this.studentDiscounts.save(p.carried);

    // The old group: the month of the move keeps its share, the months after it go.
    const own = p.oldRows.find((r) => monthOfRow(r) === p.month);
    if (own && plan.oldMonth) {
      const { amount, amountPaid } = plan.oldMonth;
      if (amount === 0 && amountPaid === 0) await this.payments.delete(own.id);
      else {
        const status = PaymentTimelineService.statusFor(amount, amountPaid, p.month, current);
        await this.payments.update(own.id, {
          amount,
          amountPaid,
          status,
          paidAt: status === 'paid' ? (own.paidAt ?? own.updatedAt) : null,
        });
      }
    }
    for (const row of p.oldRows) if (plan.clearedMonths.includes(monthOfRow(row))) await this.payments.delete(row.id);

    // The new group: each month the money reached.
    for (const m of plan.newMonths) {
      if (m.moved <= 0) continue;
      const status = PaymentTimelineService.statusFor(m.cost, m.paid, m.monthKey, current);
      const paidAt = status === 'paid' && m.paidAt ? new Date(m.paidAt) : null;
      const row = p.newRows.get(m.monthKey);
      if (row) {
        await this.payments.update(row.id, {
          amount: m.cost,
          amountPaid: m.paid,
          status,
          paymentMethod: m.paymentMethod,
          paidAt,
        });
        continue;
      }
      await this.payments.save(
        this.payments.create({
          studentId: old.studentId,
          courseId: p.to.id,
          amount: m.cost,
          amountPaid: m.paid,
          billingMonth: firstDayOfMonth(m.monthKey),
          // His first month falls due as a late starter's (after his 3rd lesson), worked out when read.
          dueDate: m.monthKey === p.firstMonth ? null : this.timelines.dueDateFor(m.monthKey),
          paymentType: 'monthly',
          paymentMethod: m.paymentMethod,
          status,
          paidAt,
          notes: null,
        }),
      );
    }

    // Payment stops: the old group's case ends as "left"; whatever is paid now may let him back.
    await this.stops.leave({ enrollmentId: old.id });
    await this.stops.refresh({ studentId: old.studentId });

    const relations = { student: true, course: true, movedToCourse: true } as const;
    const [from, to] = await Promise.all([
      this.enrollments.findOneById(old.id, { relations }),
      this.enrollments.findOneById(created.id, { relations }),
    ]);
    return { ...this.toPreview(p), from: toEnrollmentDto(from as Enrollment), to: toEnrollmentDto(to as Enrollment) };
  }

  private async prepare(enrollmentId: string, dto: MoveStudentDto, lock: boolean): Promise<Prepared> {
    // His enrolment first, FOR UPDATE: a payment recorded for him at this
    // moment holds it FOR SHARE (`PaymentsService.record`), so the two never cross.
    if (lock) {
      await this.enrollments
        .createQueryBuilder('e')
        .setLock('pessimistic_write')
        .andWhere('e.id = :id', { id: enrollmentId })
        .getOne();
    }
    const old = await this.enrollments.findOneById(enrollmentId, { relations: { student: true, course: true } });
    if (!old) throw new NotFoundException(msg('notFound.enrollment'));
    if (old.status !== 'active') throw new ConflictException(msg('move.notActive'));
    const to = await this.courses.findOneById(dto.courseId);
    if (!to) throw new NotFoundException(msg('notFound.group'));
    const { student, course: from } = old;
    if (to.id === from.id) throw new BadRequestException(msg('move.sameGroup'));

    const today = this.clock.today();
    const lastDay = dto.lastDay;
    if (lastDay > today) throw new BadRequestException(msg('move.lastDayFuture'));
    if (lastDay < old.enrollmentDate) {
      throw new BadRequestException(msg('move.lastDayBeforeStart', { date: dottedDate(old.enrollmentDate) }));
    }
    const marked = await this.marks
      .createQueryBuilder('m')
      .innerJoin('m.lesson', 'l')
      .select(`to_char(l.date, 'YYYY-MM-DD')`, 'date')
      .andWhere('m.student_id = :studentId', { studentId: old.studentId })
      .andWhere('l.course_id = :courseId', { courseId: from.id })
      .andWhere('l.date > :lastDay', { lastDay })
      .orderBy('l.date', 'ASC')
      .limit(1)
      .getRawOne<{ date: DateOnly }>();
    if (marked) throw new ConflictException(msg('move.markedAfter', { date: dottedDate(marked.date) }));

    const dayAfter = addDays(lastDay, 1);
    const startDate = to.startDate && to.startDate > dayAfter ? to.startDate : dayAfter;
    if (to.endDate && (to.endDate < today || to.endDate < startDate)) {
      throw new BadRequestException(msg('move.groupEnded', { date: dottedDate(startDate) }));
    }
    // Nobody can be adding him to that group, or bringing him back to it, meanwhile.
    if (lock) await lockEnrolment(this.enrollments, old.studentId, to.id);
    if (await this.enrollments.exists({ studentId: old.studentId, courseId: to.id, status: 'active' })) {
      throw new ConflictException(msg('move.alreadyThere'));
    }

    const [fromDiscounts, toDiscounts] = await Promise.all(
      [from.id, to.id].map((courseId) =>
        this.studentDiscounts.find({ where: { studentId: old.studentId, courseId }, relations: { discount: true } }),
      ),
    );
    const chosen = [...new Set(dto.discountIds)].map((id) => {
      const found = fromDiscounts.find((d) => d.id === id);
      if (!found) throw new NotFoundException(msg('notFound.studentDiscount'));
      return found;
    });

    const month = monthKeyOf(lastDay);
    const firstMonth = monthKeyOf(startDate);
    const carried = this.carry(chosen, toDiscounts, to.id, month, firstMonth);

    const [fromUncharged, toUncharged] = await Promise.all(
      [from.id, to.id].map(async (courseId) =>
        (await this.loader.unchargedMarks([old.studentId], [courseId])).map((u) => u.date),
      ),
    );

    // What the old group keeps of the month of the move.
    const leaving: TimelineEnrollment = { ...old, endedOn: lastDay, endedByMove: true };
    const oldCharge = (
      await this.timelines.chargesFor(leaving, from, [month], this.timelines.toEngineDiscounts(fromDiscounts), fromUncharged)
    ).get(month) as MonthCharge;

    // What each month costs him in the new group, as far ahead as a payment may go.
    const newEnrollment: TimelineEnrollment = {
      studentId: old.studentId,
      courseId: to.id,
      enrollmentDate: startDate,
      individualMonthlyFee: dto.keepOwnFee ? old.individualMonthlyFee : null,
      endedOn: null,
      startedByMove: true,
    };
    const ahead = addMonths(this.clock.currentMonthKey(), 12);
    const groupEnd = to.endDate ? monthKeyOf(to.endDate) : null;
    const lastMonth = groupEnd && groupEnd < ahead ? groupEnd : ahead;
    const targetMonths = lastMonth < firstMonth ? [firstMonth] : monthRange(firstMonth, lastMonth, 13);
    const newCharges = await this.timelines.chargesFor(
      newEnrollment,
      to,
      targetMonths,
      this.timelines.toEngineDiscounts([...toDiscounts, ...carried]),
      toUncharged,
    );

    const rowsOf = (courseId: string, fromMonth: MonthKey) => {
      const query = this.payments
        .createQueryBuilder('p')
        .andWhere('p.student_id = :studentId', { studentId: old.studentId })
        .andWhere('p.course_id = :courseId', { courseId })
        .andWhere(`p.payment_type = 'monthly'`)
        .andWhere('p.billing_month >= :from', { from: firstDayOfMonth(fromMonth) })
        .orderBy('p.billing_month', 'ASC');
      return (lock ? query.setLock('pessimistic_write') : query).getMany();
    };
    const oldRows = await rowsOf(from.id, month);
    const newRows = new Map(
      (await rowsOf(to.id, firstMonth)).filter((r) => targetMonths.includes(monthOfRow(r))).map((r) => [monthOfRow(r), r]),
    );

    // A month already recorded in the new group (an earlier spell there) is
    // billed at its own amount, as its timeline shows it; under Kunlik the
    // amount follows its inputs, so it is what the month costs now.
    const daily = await this.timelines.isDaily(to);
    const billedAt = new Map<MonthKey, number>();
    for (const m of targetMonths) {
      const row = newRows.get(m);
      billedAt.set(m, row && !daily ? Number(row.amount) : (newCharges.get(m) as MonthCharge).amount);
    }

    const plan = planMove({
      month,
      oldShare: oldCharge.amount,
      oldMonths: oldRows.map((r) => ({
        monthKey: monthOfRow(r),
        amount: Number(r.amount),
        amountPaid: Number(r.amountPaid),
        paymentMethod: r.paymentMethod,
        paidAt: Number(r.amountPaid) > 0 ? (r.paidAt ?? r.updatedAt).toISOString() : null,
      })),
      newMonths: targetMonths.map((m) => {
        const row = newRows.get(m);
        return {
          monthKey: m,
          cost: billedAt.get(m) as number,
          row: row
            ? { amount: billedAt.get(m) as number, amountPaid: Number(row.amountPaid), paymentMethod: row.paymentMethod }
            : null,
        };
      }),
    });

    return {
      old,
      student,
      from,
      to,
      lastDay,
      startDate,
      month,
      firstMonth,
      newEnrollment,
      carried,
      oldCharge,
      newCharge: newCharges.get(firstMonth) as MonthCharge,
      oldRows,
      newRows,
      billedAt,
      plan,
    };
  }

  /**
   * The chosen discounts as rows of the new group (the owner's decision 6),
   * from his first month there. A fixed sum the old group already took off its
   * share of the month of the move starts a month later, so it comes off that
   * month once; a percent covers both shares. One for a month already over,
   * and one he already holds in the new group, stay behind.
   */
  private carry(
    chosen: StudentDiscount[],
    held: StudentDiscount[],
    courseId: string,
    month: MonthKey,
    firstMonth: MonthKey,
  ): StudentDiscount[] {
    const out: StudentDiscount[] = [];
    for (const d of chosen) {
      const appliesInMoveMonth =
        d.applyTo === 'all_months'
          ? !d.fromMonth || monthKeyOf(d.fromMonth) <= month
          : d.targetMonth !== null && monthKeyOf(d.targetMonth) === month;
      const start = d.discount?.type === 'amount' && appliesInMoveMonth && firstMonth === month ? addMonths(month, 1) : firstMonth;
      const twice = held.some(
        (h) => h.discountId === d.discountId && h.applyTo === d.applyTo && (h.targetMonth ?? null) === (d.targetMonth ?? null),
      );
      if (twice) continue;
      if (d.applyTo === 'specific_month') {
        if (!d.targetMonth || monthKeyOf(d.targetMonth) < start) continue;
        out.push(this.copy(d, courseId, d.targetMonth, null));
        continue;
      }
      const from = d.fromMonth && monthKeyOf(d.fromMonth) > start ? monthKeyOf(d.fromMonth) : start;
      out.push(this.copy(d, courseId, null, from === firstMonth ? null : firstDayOfMonth(from)));
    }
    return out;
  }

  private copy(d: StudentDiscount, courseId: string, targetMonth: string | null, fromMonth: string | null): StudentDiscount {
    const row = this.studentDiscounts.create({
      studentId: d.studentId,
      courseId,
      discountId: d.discountId,
      applyTo: d.applyTo,
      targetMonth,
      fromMonth,
    });
    // For the engine's sums before it is saved; saving writes only the ids.
    row.discount = d.discount;
    return row;
  }

  private toPreview(p: Prepared): MoveStudentPreviewDto {
    const { plan } = p;
    return {
      studentId: p.old.studentId,
      studentName: `${p.student.firstName} ${p.student.lastName ?? ''}`.trim(),
      fromCourseId: p.from.id,
      fromCourseName: p.from.name,
      toCourseId: p.to.id,
      toCourseName: p.to.name,
      lastDay: p.lastDay,
      startDate: p.startDate,
      month: p.month,
      oldShare: p.oldCharge.amount,
      oldPaid: plan.oldPaid,
      oldLessons: lessons(p.oldCharge),
      moving: plan.moving,
      newMonth: p.firstMonth,
      newCharge: p.billedAt.get(p.firstMonth) ?? p.newCharge.amount,
      newLessons: lessons(p.newCharge),
      months: plan.newMonths.map((m) => ({
        monthKey: m.monthKey,
        cost: m.cost,
        paidBefore: m.paidBefore,
        moved: m.moved,
        paid: m.paid,
        owed: m.owed,
        overpaid: m.overpaid,
      })),
      owed: plan.owed,
      leftOver: plan.leftOver,
    };
  }
}
