import { ConflictException, Injectable } from '@nestjs/common';
import { type DeepPartial, IsNull, type FindManyOptions, type FindOptionsWhere } from 'typeorm';
import { msg } from '../../common/i18n';
import { firstDayOfMonth } from '@edu/core';
import { CrudService } from '../../common/services/crud.service';
import type { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Discount, StudentDiscount } from '../../database/entities';
import { PaymentStopsService } from '../payment-stops/payment-stops.service';
import type { CreateStudentDiscountDto, StudentDiscountListQueryDto } from './dto/discount.dto';

@Injectable()
export class DiscountsService extends CrudService<Discount> {
  private readonly held;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly stops: PaymentStopsService,
  ) {
    super(repos, Discount, 'notFound.discount', ['name', 'description'], ['name', 'value', 'createdAt'], {
      column: 'name',
      dir: 'ASC',
    });
    this.held = repos.forEntity(StudentDiscount);
  }

  /** A bigger discount can clear what a stopped student owes, whoever holds it. */
  override async update(id: string, data: DeepPartial<Discount>): Promise<Discount> {
    const updated = await super.update(id, data);
    await this.stops.refresh();
    return updated;
  }

  /**
   * A discount students hold can't be deleted (the owner's decision of
   * 2026-11-26): deleting it used to take it off them silently, and their next
   * bills went up with nobody told.
   */
  override async remove(id: string): Promise<Discount> {
    await this.findOne(id);
    const count = await this.held.count({ where: { discountId: id } });
    if (count > 0) throw new ConflictException(msg('discount.inUse', { count }));
    return super.remove(id);
  }
}

@Injectable()
export class StudentDiscountsService extends CrudService<StudentDiscount> {
  constructor(
    repos: TenantRepositoryFactory,
    private readonly stops: PaymentStopsService,
  ) {
    super(repos, StudentDiscount, 'notFound.studentDiscount', [], ['createdAt']);
  }

  protected override buildWhere(query: PaginationQueryDto): FindOptionsWhere<StudentDiscount> {
    const q = query as StudentDiscountListQueryDto;
    const where: FindOptionsWhere<StudentDiscount> = {};
    if (q.studentId) where.studentId = q.studentId;
    if (q.courseId) where.courseId = q.courseId;
    return where;
  }

  protected override listRelations(): FindManyOptions<StudentDiscount>['relations'] {
    return { discount: true };
  }

  override async create(dto: CreateStudentDiscountDto): Promise<StudentDiscount> {
    // Pinned to the first of the month so it matches how the timeline keys
    // months, and so the CHECK constraint accepts it.
    const targetMonth =
      dto.applyTo === 'specific_month' && dto.targetMonth ? firstDayOfMonth(dto.targetMonth.slice(0, 7)) : null;
    // The same discount twice on one student and group stacked (10% + 10%).
    const twice = await this.repo.exists({
      studentId: dto.studentId,
      courseId: dto.courseId,
      discountId: dto.discountId,
      applyTo: dto.applyTo,
      targetMonth: targetMonth ?? IsNull(),
    });
    if (twice) throw new ConflictException(msg('discount.alreadyGiven'));
    const given = await super.create({ ...dto, targetMonth });
    await this.stops.refresh({ studentId: given.studentId, courseId: given.courseId });
    return given;
  }

  override async remove(id: string): Promise<StudentDiscount> {
    const taken = await super.remove(id);
    await this.stops.refresh({ studentId: taken.studentId, courseId: taken.courseId });
    return taken;
  }
}
