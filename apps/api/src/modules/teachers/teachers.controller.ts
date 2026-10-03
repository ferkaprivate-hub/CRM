import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { AuditLog } from '../../common/audit/audit.decorator';
import { mapPage, toTeacherDto } from '../../common/serializers';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import type { Teacher } from '../../database/entities';
import type { TeacherAccountResultDto } from '@edu/contracts';
import { Permission, SchoolOnly } from '../../common/decorators/access.decorator';
import { TeacherAccountsService } from './teacher-accounts.service';
import {
  CreateTeacherAccountDto,
  CreateTeacherDto,
  UpdateTeacherAccountDto,
  UpdateTeacherDto,
} from './dto/teacher.dto';
import { TeachersService } from './teachers.service';

const describe = (verb: string) => (t: Teacher) => ({
  entityId: t.id,
  entityName: `${t.firstName} ${t.lastName}`,
  description: `${verb} teacher "${t.firstName} ${t.lastName}"`,
});

@Controller('teachers')
export class TeachersController {
  constructor(
    private readonly service: TeachersService,
    private readonly accounts: TeacherAccountsService,
  ) {}

  @Get()
  @Permission('teachers.view', 'groups.view', 'classes.view', 'curriculum.view', 'schedule.view')
  async list(@Query() query: PaginationQueryDto) {
    return mapPage(await this.service.list(query), toTeacherDto);
  }

  @Get(':id')
  @Permission('teachers.view', 'groups.view', 'classes.view', 'curriculum.view', 'schedule.view')
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    return toTeacherDto(await this.service.findOne(id));
  }

  @Post()
  @Permission('teachers.create')
  @AuditLog({ entityType: 'teacher', action: 'create', describe: describe('Created') })
  async create(@Body() dto: CreateTeacherDto) {
    return toTeacherDto(await this.service.create(dto));
  }

  @Patch(':id')
  @Permission('teachers.update')
  @AuditLog({ entityType: 'teacher', action: 'update', describe: describe('Updated') })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTeacherDto) {
    return toTeacherDto(await this.service.update(id, dto));
  }

  @Delete(':id')
  @Permission('teachers.delete')
  @AuditLog({ entityType: 'teacher', action: 'delete', describe: describe('Deleted') })
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    return toTeacherDto(await this.service.remove(id));
  }

  // ── Private schools: the teacher's own sign-in ─────────────────────────
  // The generated password is in the response once and never stored.

  @Post(':id/account')
  @Permission('teachers.accounts')
  @SchoolOnly()
  @AuditLog({
    entityType: 'teacher',
    action: 'create_login',
    describe: (r: TeacherAccountResultDto) => ({
      entityId: r.teacherId,
      entityName: r.phone,
      description: `Created a sign-in for the teacher (${r.phone})`,
    }),
  })
  createAccount(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateTeacherAccountDto) {
    return this.accounts.create(id, dto.phone, dto.roleId);
  }

  @Post(':id/account/reset-password')
  @Permission('teachers.accounts')
  @SchoolOnly()
  @AuditLog({
    entityType: 'teacher',
    action: 'reset_password',
    describe: (r: TeacherAccountResultDto) => ({
      entityId: r.teacherId,
      entityName: r.phone,
      description: `Reset the teacher's password (${r.phone})`,
    }),
  })
  resetAccountPassword(@Param('id', ParseUUIDPipe) id: string) {
    return this.accounts.resetPassword(id);
  }

  @Patch(':id/account')
  @Permission('teachers.accounts')
  @SchoolOnly()
  async setAccountStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTeacherAccountDto,
  ) {
    await this.accounts.setStatus(id, dto.status);
    return toTeacherDto(await this.service.findOne(id));
  }
}
