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

  /** Every group carries its phase, which needs today's date. A new or deleted group holds nobody. */
  private readonly toDto = (c: Course) => toCourseDto(c, this.service.phaseOf(c));

  /** A group with how many students it holds now. */
  private async withCount(c: Course) {
    const counts = await this.service.enrolledCounts([c.id]);
    return toCourseDto(c, this.service.phaseOf(c), counts.get(c.id) ?? 0);
  }

  @Get()
  @Permission('groups.view', 'students.view', 'payments.view', 'debtors.view', 'cameras.view', 'schedule.view')
  async list(@Query() query: PaginationQueryDto) {
    const page = await this.service.list(query);
    const counts = await this.service.enrolledCounts(page.items.map((c) => c.id));
    return mapPage(page, (c) => toCourseDto(c, this.service.phaseOf(c), counts.get(c.id) ?? 0));
  }

  @Get(':id')
  @Permission('groups.view', 'students.view', 'payments.view', 'debtors.view', 'cameras.view')
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.withCount(await this.service.findOne(id));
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
    return this.withCount(await this.service.update(id, dto));
  }

  @Delete(':id')
  @Permission('groups.delete')
  @AuditLog({ entityType: 'course', action: 'delete', describe: describe('Deleted') })
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.toDto(await this.service.remove(id));
  }
}
