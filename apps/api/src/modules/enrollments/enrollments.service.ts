import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { MoreThan, type FindManyOptions, type FindOptionsWhere } from 'typeorm';
import { addMonths, firstDayOfMonth, monthKeyOf } from '@edu/core';
import { can, type Grants } from '@edu/contracts';
import { ClockService } from '../../common/services/clock.service';
import { TenantContext } from '../../common/tenant/tenant-context';
import { CrudService } from '../../common/services/crud.service';
import type { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Course, Discount, Enrollment, Payment, Student, StudentDiscount } from '../../database/entities';
import { PaymentTimelineService } from '../finance/payment-timeline.service';
import { PaymentStopsService } from '../payment-stops/payment-stops.service';
import type { CreateEnrollmentDto, UpdateEnrollmentDto } from './dto/enrollment.dto';
import type { EnrollmentListQueryDto } from './dto/enrollment-query.dto';
import { lockEnrolment } from './enrollment-lock';
import { msg } from '../../common/i18n';

@Injectable()
export class EnrollmentsService extends CrudService<Enrollment> {
  private readonly students;
  private readonly courses;
  private readonly discounts;
  private readonly studentDiscounts;
  private readonly payments;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly clock: ClockService,
    private readonly tenant: TenantContext,
    private readonly timelines: PaymentTimelineService,
    private readonly stops: PaymentStopsService,
  ) {
    super(repos, Enrollment, 'notFound.enrollment', [], ['enrollmentDate', 'createdAt'], {
      column: 'enrollmentDate',
      dir: 'DESC',
    });
    this.students = repos.forEntity(Student);
    this.courses = repos.forEntity(Course);
    this.discounts = repos.forEntity(Discount);
    this.studentDiscounts = repos.forEntity(StudentDiscount);
    this.payments = repos.forEntity(Payment);
  }

  protected override buildWhere(query: PaginationQueryDto): FindOptionsWhere<Enrollment> {
    const q = query as EnrollmentListQueryDto;
    const where: FindOptionsWhere<Enrollment> = {};
    if (q.studentId) where.studentId = q.studentId;
    if (q.courseId) where.courseId = q.courseId;
    if (q.status) where.status = q.status;
    return where;
  }

  protected override listRelations(): FindManyOptions<Enrollment>['relations'] {
    return { student: true, course: true, movedToCourse: true };
  }

  override async create(dto: CreateEnrollmentDto, grants?: Grants): Promise<Enrollment> {
    // Both parents are read through the tenant repository, so a reference to
    // another organization's row simply is not found. The composite foreign key
    // would refuse it anyway; this exists to return a clear 404 rather than a
    // constraint error.
    const student = await this.students.findOneById(dto.studentId);
    if (!student) throw new NotFoundException(msg('notFound.student'));

    const course = await this.courses.findOneById(dto.courseId);
    if (!course) throw new NotFoundException(msg('notFound.group'));

    // Locked before it is asked, so of two requests at once the second sees the first.
    await lockEnrolment(this.repo, student.id, course.id);
    const existing = await this.repo.findOne({
      where: { studentId: dto.studentId, courseId: dto.courseId, status: 'active' },
    });
    if (existing) {
      throw new ConflictException(msg('enrollment.duplicate'));
    }

    const { discountId, discountThisMonth, ...fields } = dto;
    const centre = this.tenant.orgType === 'course_center';
    if (centre) this.assertNotBeforeGroup(course, dto.enrollmentDate);
    const discount = centre && discountId ? await this.discounts.findOneById(discountId) : null;
    if (centre && discountId) {
      // The same right as giving a discount from the group page afterwards.
      if (!can(grants, 'students.update')) throw new ForbiddenException(msg('generic.forbidden'));
      if (!discount) throw new NotFoundException(msg('notFound.discount'));
    }

    const enrollment = await super.create({
      ...fields,
      individualMonthlyFee: fields.individualMonthlyFee ?? null,
    });

    // A student coming back may still hold this discount from before; a second
    // copy would stack.
    const alreadyHeld =
      discount &&
      (await this.studentDiscounts.exists({
        studentId: enrollment.studentId,
        courseId: enrollment.courseId,
        discountId: discount.id,
        applyTo: 'all_months',
      }));
    if (discount && !alreadyHeld) {
      // "Apply to the month they join" unticked starts it the month after the
      // first one billed (the owner's decision: ticked by default).
      const enrolled = monthKeyOf(enrollment.enrollmentDate);
      const started = course.startDate ? monthKeyOf(course.startDate) : null;
      const joined = started && started > enrolled ? started : enrolled;
      await this.studentDiscounts.save(
        this.studentDiscounts.create({
          studentId: enrollment.studentId,
          courseId: enrollment.courseId,
          discountId: discount.id,
          applyTo: 'all_months',
          targetMonth: null,
          fromMonth: discountThisMonth === false ? firstDayOfMonth(addMonths(joined, 1)) : null,
        }),
      );
    }
    return enrollment;
  }

  /**
   * Leaving is dated. Attendance has to answer "who was in the group that day"
   * for past dates, and a status alone only says who is in it now.
   */
  override async update(id: string, dto: UpdateEnrollmentDto): Promise<Enrollment> {
    // FOR UPDATE, as moving the student takes it: one decision about the
    // enrolment at a time, or a withdrawal read before a move commits would
    // overwrite the move's last day with today's.
    await this.repo.createQueryBuilder('e').setLock('pessimistic_write').andWhere('e.id = :id', { id }).getOne();
    const before = await this.findOne(id);
    const left = dto.status !== undefined && dto.status !== 'active' && before.status === 'active';
    const returned = dto.status === 'active' && before.status !== 'active';
    // Bringing an old enrolment back while the student is in the group again
    // under a newer one would bill them twice; creating one already refuses it.
    if (returned) {
      await lockEnrolment(this.repo, before.studentId, before.courseId);
      const other = await this.repo.findOne({
        where: { studentId: before.studentId, courseId: before.courseId, status: 'active' },
      });
      if (other && other.id !== id) throw new ConflictException(msg('enrollment.duplicate'));
    }
    if (dto.enrollmentDate !== undefined && this.tenant.orgType === 'course_center') {
      const course = await this.courses.findOneById(before.courseId);
      if (course) this.assertNotBeforeGroup(course, dto.enrollmentDate);
    }
    const updated = await super.update(id, {
      ...dto,
      ...(left ? { endedOn: this.clock.today() } : {}),
      // Back in the group: whatever move took him away is over, and he is billed as anyone here.
      ...(returned ? { endedOn: null, endedByMove: false, movedToCourseId: null } : {}),
      // Someone who comes back starts clean: "Continue studies" was for then.
      ...(left || returned ? { stopsForgivenMonth: null } : {}),
    });

    // A Kunlik month already recorded follows who was there and at what fee.
    const pair = { studentId: before.studentId, courseId: before.courseId };
    const startMoved = dto.enrollmentDate !== undefined && dto.enrollmentDate !== before.enrollmentDate;
    const feeMoved =
      dto.individualMonthlyFee !== undefined && (dto.individualMonthlyFee ?? null) !== (before.individualMonthlyFee ?? null);
    if (startMoved) await this.timelines.recalculate(pair);
    else if (left || returned || feeMoved) {
      await this.timelines.recalculate(pair, { fromMonth: this.clock.currentMonthKey() });
    }
    // Leaving ends a payment stop; a new fee or start date can clear what is late.
    await this.stops.refresh(pair);
    return updated;
  }

  /**
   * A centre student's start in a group can't be before the group starts (the
   * owner's decision of 2026-11-26): it is where billing counts from, so it
   * billed months the group never had.
   */
  private assertNotBeforeGroup(course: Course, date: string): void {
    if (course.startDate && date < course.startDate) {
      throw new BadRequestException(msg('enrollment.beforeGroupStart', { date: course.startDate }));
    }
  }

  /**
   * Money received keeps its enrolment (the owner's decision of 2026-11-26):
   * without it the months fall off the student's timeline. Withdrawing is how
   * someone leaves.
   */
  override async remove(id: string): Promise<Enrollment> {
    const enrollment = await this.findOne(id);
    const paid = await this.payments.exists({
      studentId: enrollment.studentId,
      courseId: enrollment.courseId,
      amountPaid: MoreThan(0),
    });
    if (paid) throw new ConflictException(msg('enrollment.hasPayments'));
    await this.stops.leave({ enrollmentId: id });
    return super.remove(id);
  }
}
