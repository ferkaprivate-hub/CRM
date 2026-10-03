import { Permission } from '../../common/decorators/access.decorator';
import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { AuditLog } from '../../common/audit/audit.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import type { Discount, StudentDiscount } from '../../database/entities';
import {
  CreateDiscountDto,
  CreateStudentDiscountDto,
  StudentDiscountListQueryDto,
  UpdateDiscountDto,
} from './dto/discount.dto';
import { DiscountsService, StudentDiscountsService } from './discounts.service';

const describe = (verb: string) => (d: Discount) => ({
  entityId: d.id,
  entityName: d.name,
  description: `${verb} discount "${d.name}"`,
});

@Controller('discounts')
export class DiscountsController {
  constructor(private readonly service: DiscountsService) {}

  @Get()
  @Permission('settings.view', 'students.view')
  list(@Query() query: PaginationQueryDto) {
    return this.service.list(query);
  }

  @Post()
  @Permission('settings.update')
  @AuditLog({ entityType: 'discount', action: 'create', describe: describe('Created') })
  create(@Body() dto: CreateDiscountDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  @Permission('settings.update')
  @AuditLog({ entityType: 'discount', action: 'update', describe: describe('Updated') })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateDiscountDto) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @Permission('settings.update')
  @AuditLog({ entityType: 'discount', action: 'delete', describe: describe('Deleted') })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.remove(id);
  }
}

@Controller('student-discounts')
export class StudentDiscountsController {
  constructor(private readonly service: StudentDiscountsService) {}

  @Get()
  @Permission('students.view')
  list(@Query() query: StudentDiscountListQueryDto) {
    return this.service.list(query);
  }

  @Post()
  @Permission('students.update')
  @AuditLog({
    entityType: 'student_discount',
    action: 'create',
    describe: (sd: StudentDiscount) => ({
      entityId: sd.id,
      entityName: sd.discount?.name ?? sd.discountId,
      description: `Applied discount "${sd.discount?.name ?? ''}" to a student`,
      metadata: { discountName: sd.discount?.name ?? null },
    }),
  })
  create(@Body() dto: CreateStudentDiscountDto) {
    return this.service.create(dto);
  }

  @Delete(':id')
  @Permission('students.update')
  @AuditLog({
    entityType: 'student_discount',
    action: 'delete',
    describe: (sd: StudentDiscount) => ({
      entityId: sd.id,
      entityName: sd.discount?.name ?? sd.discountId,
      description: 'Removed a student discount',
    }),
  })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.remove(id);
  }
}
