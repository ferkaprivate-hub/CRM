import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { FindManyOptions, FindOptionsWhere } from 'typeorm';
import { addMonths, firstDayOfMonth, monthKeyOf } from '@edu/core';
import { can, type Grants } from '@edu/contracts';
import { ClockService } from '../../common/services/clock.service';
import { TenantContext } from '../../common/tenant/tenant-context';
import { CrudService } from '../../common/services/crud.service';
import type { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Course, Discount, Enrollment, Student, StudentDiscount } from '../../database/entities';
import { PaymentTimelineService } from '../finance/payment-timeline.service';
import type { CreateEnrollmentDto, UpdateEnrollmentDto } from './dto/enrollment.dto';
import type { EnrollmentListQueryDto } from './dto/enrollment-query.dto';
import { msg } from '../../common/i18n';

@Injectable()
export class EnrollmentsService extends CrudService<Enrollment> {
  private readonly students;
  private readonly courses;
  private readonly discounts;
  private readonly studentDiscounts;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly clock: ClockService,
    private readonly tenant: TenantContext,
    private readonly timelines: PaymentTimelineService,
  ) {
    super(repos, Enrollment, 'notFound.enrollment', [], ['enrollmentDate', 'createdAt'], {
      column: 'enrollmentDate',
      dir: 'DESC',
    });
    this.students = repos.forEntity(Student);
    this.courses = repos.forEntity(Course);
    this.discounts = repos.forEntity(Discount);
    this.studentDiscounts = repos.forEntity(StudentDiscount);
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
    return { student: true, course: true };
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

    const existing = await this.repo.findOne({
      where: { studentId: dto.studentId, courseId: dto.courseId, status: 'active' },
    });
    if (existing) {
      throw new ConflictException(msg('enrollment.duplicate'));
    }

    const { discountId, discountThisMonth, ...fields } = dto;
    const centre = this.tenant.orgType === 'course_center';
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

    if (discount) {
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
    const before = await this.findOne(id);
    const left = dto.status !== undefined && dto.status !== 'active' && before.status === 'active';
    const returned = dto.status === 'active' && before.status !== 'active';
    const updated = await super.update(id, {
      ...dto,
      ...(left ? { endedOn: this.clock.today() } : {}),
      ...(returned ? { endedOn: null } : {}),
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
    return updated;
  }
}
