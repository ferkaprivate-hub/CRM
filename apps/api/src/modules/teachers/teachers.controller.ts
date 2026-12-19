import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AuditLog } from '../../common/audit/audit.decorator';
import { mapPage, toTeacherDto } from '../../common/serializers';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import type { Teacher } from '../../database/entities';
import type { TeacherAccountResultDto } from '@edu/contracts';
import { Permission } from '../../common/decorators/access.decorator';
import type { AuthenticatedPrincipal } from '../auth/jwt.types';
import { SalaryAccessService } from '../salaries/salary-access.service';
import { TeacherSalaryService } from '../salaries/teacher-salary.service';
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
    private readonly salaryAccess: SalaryAccessService,
    private readonly salaries: TeacherSalaryService,
  ) {}

  private principal(req: Request): AuthenticatedPrincipal {
    return (req as Request & { principal: AuthenticatedPrincipal }).principal;
  }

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

  /** The teacher's page: groups, a school's classes and subjects, and work periods. */
  @Get(':id/teaching')
  @Permission('teachers.view')
  teaching(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.teaching(id);
  }

  /**
   * `salaryTariffId` (a centre's, with `salaries.tariffs`) puts the teacher
   * on a tariff in the same transaction, so adding a teacher is one step.
   */
  @Post()
  @Permission('teachers.create')
  @AuditLog({ entityType: 'teacher', action: 'create', describe: describe('Created') })
  async create(@Body() dto: CreateTeacherDto, @Req() req: Request) {
    if (dto.salaryTariffId !== undefined) this.salaryAccess.assertCanSetTariff(this.principal(req).grants);
    const teacher = await this.service.createTeacher(dto);
    if (dto.salaryTariffId !== undefined) await this.salaries.assign(teacher, dto.salaryTariffId);
    return toTeacherDto(teacher);
  }

  @Patch(':id')
  @Permission('teachers.update')
  @AuditLog({ entityType: 'teacher', action: 'update', describe: describe('Updated') })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTeacherDto, @Req() req: Request) {
    if (dto.salaryTariffId !== undefined) this.salaryAccess.assertCanSetTariff(this.principal(req).grants);
    const teacher = await this.service.updateTeacher(id, dto);
    if (dto.salaryTariffId !== undefined) await this.salaries.assign(teacher, dto.salaryTariffId);
    return toTeacherDto(teacher);
  }

  @Delete(':id')
  @Permission('teachers.delete')
  @AuditLog({ entityType: 'teacher', action: 'delete', describe: describe('Deleted') })
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    return toTeacherDto(await this.service.remove(id));
  }

  // ── The teacher's own sign-in ─────────────────────────────────────────
  // The generated password is in the response once and never stored.

  @Post(':id/account')
  @Permission('teachers.accounts')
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
  async setAccountStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTeacherAccountDto,
  ) {
    await this.accounts.setStatus(id, dto.status);
    return toTeacherDto(await this.service.findOne(id));
  }
}
