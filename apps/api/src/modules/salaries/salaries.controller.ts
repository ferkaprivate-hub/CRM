import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import type {
  DeleteSalaryTariffResultDto,
  SalaryAdjustmentResultDto,
  SalaryPayoutResultDto,
  SalaryTariffDto,
  TeacherSalaryDto,
} from '@edu/contracts';
import { AuditLog } from '../../common/audit/audit.decorator';
import { CentreOnly, Permission } from '../../common/decorators/access.decorator';
import { SalariesService } from './salaries.service';
import { SalaryAccessService } from './salary-access.service';
import { SalaryAdjustmentsService } from './salary-adjustments.service';
import { SalaryTariffsService } from './salary-tariffs.service';
import { TeacherSalaryService } from './teacher-salary.service';
import {
  CancelSalaryAdjustmentDto,
  CancelSalaryPayoutDto,
  CreateSalaryTariffDto,
  GiveSalaryAdjustmentDto,
  RecordSalaryPayoutDto,
  SalaryMonthQueryDto,
  SetTeacherSalaryDto,
  UpdateSalaryTariffDto,
} from './dto/salary.dto';

const TYPE_NAMES = { per_lesson: 'per lesson', per_student: 'per student', monthly: 'fixed monthly' } as const;

const payoutEntry = (verb: string) => (r: SalaryPayoutResultDto) => ({
  entityId: r.payout.id,
  entityName: r.teacherName,
  description: `${verb} a salary payout of ${r.payout.amount} for ${r.month} to ${r.teacherName}`,
  metadata: { amount: r.payout.amount, month: r.month, teacherId: r.teacherId },
});

const adjustmentEntry = (verb: string) => (r: SalaryAdjustmentResultDto) => ({
  entityId: r.adjustment.id,
  entityName: r.teacherName,
  description: `${verb} a ${r.adjustment.kind === 'kpi' ? 'KPI' : 'penalty'} of ${r.adjustment.amount} for ${r.month}: ${r.teacherName}`,
  metadata: {
    kind: r.adjustment.kind,
    amount: r.adjustment.amount,
    month: r.month,
    teacherId: r.teacherId,
    reason: r.adjustment.reason,
  },
});

const tariffEntry = (verb: string) => (t: SalaryTariffDto) => ({
  entityId: t.id,
  entityName: t.name,
  description: `${verb} the ${TYPE_NAMES[t.type]} salary tariff "${t.name}" (${t.amount} from ${t.amountFrom})`,
  metadata: { name: t.name, type: t.type, amount: t.amount, month: t.amountFrom },
});

/**
 * Teacher salaries — course centres only, and web only for now (the owner's
 * scope of 2026-12-08). Nothing here is in the mobile contract.
 */
@Controller('salaries')
@CentreOnly()
export class SalariesController {
  constructor(
    private readonly service: SalariesService,
    private readonly adjustments: SalaryAdjustmentsService,
  ) {}

  @Get()
  @Permission('salaries.view')
  month(@Query() query: SalaryMonthQueryDto) {
    return this.service.month(query.month);
  }

  @Get(':teacherId')
  @Permission('salaries.view')
  detail(@Param('teacherId', ParseUUIDPipe) teacherId: string, @Query() query: SalaryMonthQueryDto) {
    return this.service.detail(teacherId, query.month);
  }

  @Post(':teacherId/payouts')
  @Permission('salaries.pay')
  @AuditLog({ entityType: 'salary_payout', action: 'record', describe: payoutEntry('Recorded') })
  record(@Param('teacherId', ParseUUIDPipe) teacherId: string, @Body() dto: RecordSalaryPayoutDto) {
    return this.service.recordPayout(teacherId, dto);
  }

  @Post('payouts/:id/cancel')
  @Permission('salaries.pay')
  @AuditLog({ entityType: 'salary_payout', action: 'cancel', describe: payoutEntry('Cancelled') })
  cancel(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelSalaryPayoutDto) {
    return this.service.cancelPayout(id, dto);
  }

  /** KPI and penalties take the permission that records payouts: both change what a teacher is paid. */
  @Post(':teacherId/adjustments')
  @Permission('salaries.pay')
  @AuditLog({ entityType: 'salary_adjustment', action: 'give', describe: adjustmentEntry('Gave') })
  giveAdjustment(@Param('teacherId', ParseUUIDPipe) teacherId: string, @Body() dto: GiveSalaryAdjustmentDto) {
    return this.adjustments.give(teacherId, dto);
  }

  @Post('adjustments/:id/cancel')
  @Permission('salaries.pay')
  @AuditLog({ entityType: 'salary_adjustment', action: 'cancel', describe: adjustmentEntry('Cancelled') })
  cancelAdjustment(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelSalaryAdjustmentDto) {
    return this.adjustments.cancel(id, dto);
  }
}

@Controller('salary-tariffs')
@CentreOnly()
export class SalaryTariffsController {
  constructor(
    private readonly service: SalaryTariffsService,
    private readonly access: SalaryAccessService,
  ) {}

  /** Read by Settings, the teacher form and the Salaries page's "Set tariff". */
  @Get()
  @Permission('salaries.view')
  list() {
    return this.service.list();
  }

  @Post()
  @Permission('salaries.tariffs')
  @AuditLog({ entityType: 'salary_tariff', action: 'create', describe: tariffEntry('Created') })
  create(@Body() dto: CreateSalaryTariffDto) {
    this.access.assertCanWrite();
    return this.service.create(dto);
  }

  @Patch(':id')
  @Permission('salaries.tariffs')
  @AuditLog({ entityType: 'salary_tariff', action: 'update', describe: tariffEntry('Updated') })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSalaryTariffDto) {
    this.access.assertCanWrite();
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @Permission('salaries.tariffs')
  @AuditLog({
    entityType: 'salary_tariff',
    action: 'delete',
    describe: (r: DeleteSalaryTariffResultDto) => ({
      entityId: r.id,
      entityName: r.name,
      description: `${r.archived ? 'Archived' : 'Deleted'} the ${TYPE_NAMES[r.type]} salary tariff "${r.name}"`,
      metadata: { name: r.name, type: r.type, archived: r.archived },
    }),
  })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    this.access.assertCanWrite();
    return this.service.remove(id);
  }
}

/** A teacher's tariff and months, for their page. */
@Controller('teachers')
@CentreOnly()
export class TeacherSalaryController {
  constructor(
    private readonly salaries: SalariesService,
    private readonly terms: TeacherSalaryService,
    private readonly access: SalaryAccessService,
  ) {}

  @Get(':id/salary')
  @Permission('salaries.view')
  salary(@Param('id', ParseUUIDPipe) id: string) {
    return this.terms.salaryOf(id);
  }

  @Put(':id/salary')
  @Permission('salaries.tariffs')
  @AuditLog({
    entityType: 'teacher',
    action: 'set_salary',
    describe: (r: TeacherSalaryDto) => ({
      entityId: r.teacherId,
      entityName: r.teacherName,
      description: r.current
        ? `Put ${r.teacherName} on the salary tariff "${r.current.tariffName}" (${r.current.amount}) from ${r.currentMonth}`
        : `Took ${r.teacherName} off any salary tariff from ${r.currentMonth}`,
      metadata: {
        tariff: r.current?.tariffName ?? null,
        type: r.current?.salaryType ?? null,
        amount: r.current?.amount ?? null,
        month: r.currentMonth,
      },
    }),
  })
  async setSalary(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetTeacherSalaryDto) {
    this.access.assertCanWrite();
    const teacher = await this.access.requireTeacher(id);
    return this.terms.assign(teacher, dto.tariffId);
  }

  @Get(':id/salary-months')
  @Permission('salaries.view')
  months(@Param('id', ParseUUIDPipe) id: string) {
    return this.salaries.months(id);
  }
}
