import { Permission } from '../../common/decorators/access.decorator';
import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { AuditLog } from '../../common/audit/audit.decorator';
import { mapPage, toStudentDto } from '../../common/serializers';
import type { Student } from '../../database/entities';
import { CreateStudentDto, UpdateStudentDto } from './dto/student.dto';
import { StudentListQueryDto } from './dto/student-query.dto';
import { StudentsService } from './students.service';

const describe = (verb: string) => (s: Student) => ({
  entityId: s.id,
  entityName: `${s.firstName} ${s.lastName}`,
  description: `${verb} student "${s.firstName} ${s.lastName}"`,
});

@Controller('students')
export class StudentsController {
  constructor(private readonly service: StudentsService) {}

  @Get()
  @Permission('students.view', 'groups.view', 'payments.view', 'debtors.view')
  async list(@Query() query: StudentListQueryDto) {
    return mapPage(await this.service.list(query), toStudentDto);
  }

  @Get(':id')
  @Permission('students.view', 'groups.view', 'payments.view', 'debtors.view')
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    return toStudentDto(await this.service.findOne(id));
  }

  @Post()
  @Permission('students.create')
  @AuditLog({ entityType: 'student', action: 'create', describe: describe('Created') })
  async create(@Body() dto: CreateStudentDto) {
    return toStudentDto(await this.service.create(dto));
  }

  @Patch(':id')
  @Permission('students.update')
  @AuditLog({ entityType: 'student', action: 'update', describe: describe('Updated') })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateStudentDto) {
    return toStudentDto(await this.service.update(id, dto));
  }

  @Delete(':id')
  @Permission('students.delete')
  @AuditLog({ entityType: 'student', action: 'delete', describe: describe('Deleted') })
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    return toStudentDto(await this.service.remove(id));
  }
}
