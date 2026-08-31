import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { AuditLog } from '../../common/audit/audit.decorator';
import { mapPage, toPaymentDto } from '../../common/serializers';
import type { Payment } from '../../database/entities';
import { CreatePaymentDto, UpdatePaymentDto } from './dto/payment.dto';
import { PaymentListQueryDto, TimelineQueryDto } from './dto/payment-query.dto';
import { GenerateMonthDto, MarkPaidDto, RecordPaymentDto } from './dto/record-payment.dto';
import { PaymentsService } from './payments.service';

const who = (p: Payment) =>
  p.student ? `${p.student.firstName} ${p.student.lastName}` : p.studentId.slice(0, 8);

const describe = (verb: string) => (p: Payment) => ({
  entityId: p.id,
  entityName: who(p),
  description: `${verb} payment of ${p.amountPaid} for ${who(p)} (${String(p.billingMonth).slice(0, 7)})`,
});

@Controller('payments')
export class PaymentsController {
  constructor(private readonly service: PaymentsService) {}

  @Get()
  async list(@Query() query: PaymentListQueryDto) {
    return mapPage(await this.service.list(query), toPaymentDto);
  }

  @Get('timeline')
  timeline(@Query() query: TimelineQueryDto) {
    return this.service.timeline(query);
  }

  @Get(':id')
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    return toPaymentDto(await this.service.findOne(id));
  }

  /**
   * The endpoint that replaced the client's insert-vs-update branching. The
   * server finds or creates the month's row and computes what it is worth.
   */
  @Post('record')
  @AuditLog({ entityType: 'payment', action: 'record', describe: describe('Recorded') })
  record(@Body() dto: RecordPaymentDto) {
    return this.service.record(dto);
  }

  @Post(':id/mark-paid')
  @AuditLog({ entityType: 'payment', action: 'mark_paid', describe: describe('Settled') })
  markPaid(@Param('id', ParseUUIDPipe) id: string, @Body() dto: MarkPaidDto) {
    return this.service.markPaid(id, dto.paymentMethod);
  }

  @Post('generate-month')
  generateMonth(@Body() dto: GenerateMonthDto) {
    return this.service.generateMonth(dto.billingMonth);
  }

  @Post()
  @AuditLog({ entityType: 'payment', action: 'create', describe: describe('Created') })
  create(@Body() dto: CreatePaymentDto) {
    return this.service.create(dto as never);
  }

  @Patch(':id')
  @AuditLog({ entityType: 'payment', action: 'update', describe: describe('Updated') })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePaymentDto) {
    return this.service.update(id, dto as never);
  }

  @Delete(':id')
  @AuditLog({ entityType: 'payment', action: 'delete', describe: describe('Deleted') })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.remove(id);
  }
}
