import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { AuditLog } from '../../common/audit/audit.decorator';
import { mapPage, toEnrollmentDto } from '../../common/serializers';
import type { Enrollment } from '../../database/entities';
import { CreateEnrollmentDto, UpdateEnrollmentDto } from './dto/enrollment.dto';
import { EnrollmentListQueryDto } from './dto/enrollment-query.dto';
import { EnrollmentsService } from './enrollments.service';

const name = (e: Enrollment) =>
  e.student && e.course ? `${e.student.firstName} ${e.student.lastName} → ${e.course.name}` : e.id;

const describe = (verb: string) => (e: Enrollment) => ({
  entityId: e.id,
  entityName: name(e),
  description: `${verb} enrollment ${name(e)}`,
});

@Controller('enrollments')
export class EnrollmentsController {
  constructor(private readonly service: EnrollmentsService) {}

  @Get()
  async list(@Query() query: EnrollmentListQueryDto) {
    return mapPage(await this.service.list(query), toEnrollmentDto);
  }

  @Get(':id')
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    return toEnrollmentDto(await this.service.findOne(id));
  }

  @Post()
  @AuditLog({ entityType: 'enrollment', action: 'create', describe: describe('Created') })
  create(@Body() dto: CreateEnrollmentDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  @AuditLog({ entityType: 'enrollment', action: 'update', describe: describe('Updated') })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateEnrollmentDto) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @AuditLog({ entityType: 'enrollment', action: 'delete', describe: describe('Deleted') })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.remove(id);
  }
}
