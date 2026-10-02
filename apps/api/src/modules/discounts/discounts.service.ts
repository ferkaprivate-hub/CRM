import { Injectable } from '@nestjs/common';
import type { FindManyOptions, FindOptionsWhere } from 'typeorm';
import { firstDayOfMonth } from '@edu/core';
import { CrudService } from '../../common/services/crud.service';
import type { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Discount, StudentDiscount } from '../../database/entities';
import type { CreateStudentDiscountDto, StudentDiscountListQueryDto } from './dto/discount.dto';

@Injectable()
export class DiscountsService extends CrudService<Discount> {
  constructor(repos: TenantRepositoryFactory) {
    super(repos, Discount, 'notFound.discount', ['name', 'description'], ['name', 'value', 'createdAt'], {
      column: 'name',
      dir: 'ASC',
    });
  }
}

@Injectable()
export class StudentDiscountsService extends CrudService<StudentDiscount> {
  constructor(repos: TenantRepositoryFactory) {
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
    return super.create({
      ...dto,
      // Pinned to the first of the month so it matches how the timeline keys
      // months, and so the CHECK constraint accepts it.
      targetMonth:
        dto.applyTo === 'specific_month' && dto.targetMonth
          ? firstDayOfMonth(dto.targetMonth.slice(0, 7))
          : null,
    });
  }
}
