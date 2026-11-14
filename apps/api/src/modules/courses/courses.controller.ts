import { Permission } from '../../common/decorators/access.decorator';
import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { AuditLog } from '../../common/audit/audit.decorator';
import { mapPage, toCourseDto } from '../../common/serializers';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import type { Course } from '../../database/entities';
import { CoursesService } from './courses.service';
import { CreateCourseDto, UpdateCourseDto } from './dto/course.dto';

const describe = (verb: string) => (c: Course) => ({
  entityId: c.id,
  entityName: c.name,
  description: `${verb} group "${c.name}"`,
});

@Controller('courses')
export class CoursesController {
  constructor(private readonly service: CoursesService) {}

  /** A school's group carries its phase, which needs today's date. */
  private readonly toDto = (c: Course) => toCourseDto(c, this.service.phaseOf(c));

  @Get()
  @Permission('groups.view', 'students.view', 'payments.view', 'debtors.view', 'cameras.view', 'schedule.view')
  async list(@Query() query: PaginationQueryDto) {
    return mapPage(await this.service.list(query), this.toDto);
  }

  @Get(':id')
  @Permission('groups.view', 'students.view', 'payments.view', 'debtors.view', 'cameras.view')
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.toDto(await this.service.findOne(id));
  }

  @Post()
  @Permission('groups.create')
  @AuditLog({ entityType: 'course', action: 'create', describe: describe('Created') })
  async create(@Body() dto: CreateCourseDto) {
    return this.toDto(await this.service.create(dto));
  }

  @Patch(':id')
  @Permission('groups.update')
  @AuditLog({ entityType: 'course', action: 'update', describe: describe('Updated') })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCourseDto) {
    return this.toDto(await this.service.update(id, dto));
  }

  @Delete(':id')
  @Permission('groups.delete')
  @AuditLog({ entityType: 'course', action: 'delete', describe: describe('Deleted') })
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.toDto(await this.service.remove(id));
  }
}
