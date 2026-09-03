import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { AuditLog } from '../../common/audit/audit.decorator';
import { mapPage, toTeacherDto } from '../../common/serializers';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import type { Teacher } from '../../database/entities';
import { CreateTeacherDto, UpdateTeacherDto } from './dto/teacher.dto';
import { TeachersService } from './teachers.service';

const describe = (verb: string) => (t: Teacher) => ({
  entityId: t.id,
  entityName: `${t.firstName} ${t.lastName}`,
  description: `${verb} teacher "${t.firstName} ${t.lastName}"`,
});

@Controller('teachers')
export class TeachersController {
  constructor(private readonly service: TeachersService) {}

  @Get()
  async list(@Query() query: PaginationQueryDto) {
    return mapPage(await this.service.list(query), toTeacherDto);
  }

  @Get(':id')
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    return toTeacherDto(await this.service.findOne(id));
  }

  @Post()
  @AuditLog({ entityType: 'teacher', action: 'create', describe: describe('Created') })
  async create(@Body() dto: CreateTeacherDto) {
    return toTeacherDto(await this.service.create(dto));
  }

  @Patch(':id')
  @AuditLog({ entityType: 'teacher', action: 'update', describe: describe('Updated') })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTeacherDto) {
    return toTeacherDto(await this.service.update(id, dto));
  }

  @Delete(':id')
  @AuditLog({ entityType: 'teacher', action: 'delete', describe: describe('Deleted') })
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    return toTeacherDto(await this.service.remove(id));
  }
}
