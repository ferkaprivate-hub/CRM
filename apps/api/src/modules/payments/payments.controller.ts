import { Permission } from '../../common/decorators/access.decorator';
import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { AuditLog } from '../../common/audit/audit.decorator';
import { mapPage, toPaymentDto } from '../../common/serializers';
import type { PaymentDto } from '@edu/contracts';
import { CreatePaymentDto, UpdatePaymentDto } from './dto/payment.dto';
import { PaymentListQueryDto, TimelineQueryDto } from './dto/payment-query.dto';
import { GenerateMonthDto, MarkPaidDto, RecordPaymentDto } from './dto/record-payment.dto';
import { PaymentsService } from './payments.service';

// Every handler returns a PaymentDto now, so the audit description reads the
// flattened `studentName` rather than a nested relation that may not be loaded.
const who = (p: PaymentDto) => p.studentName || p.studentId.slice(0, 8);

const describe = (verb: string) => (p: PaymentDto) => ({
  entityId: p.id,
  entityName: who(p),
  description: `${verb} payment of ${p.amountPaid} for ${who(p)} (${p.billingMonth})`,
  metadata: { amount: p.amountPaid, month: p.billingMonth },
});

@Controller('payments')
export class PaymentsController {
  constructor(private readonly service: PaymentsService) {}

  @Get()
  @Permission('payments.view')
  async list(@Query() query: PaymentListQueryDto) {
    return mapPage(await this.service.list(query), toPaymentDto);
  }

  @Get('timeline')
  @Permission('payments.view')
  timeline(@Query() query: TimelineQueryDto) {
    return this.service.timeline(query);
  }

  @Get(':id')
  @Permission('payments.view')
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    return toPaymentDto(await this.service.findOne(id));
  }

  /**
   * The endpoint that replaced the client's insert-vs-update branching. The
   * server finds or creates the month's row and computes what it is worth.
   */
  @Post('record')
  @Permission('payments.create')
  @AuditLog({ entityType: 'payment', action: 'record', describe: describe('Recorded') })
  async record(@Body() dto: RecordPaymentDto) {
    return toPaymentDto(await this.service.record(dto));
  }

  @Post(':id/mark-paid')
  @Permission('payments.create')
  @AuditLog({ entityType: 'payment', action: 'mark_paid', describe: describe('Settled') })
  async markPaid(@Param('id', ParseUUIDPipe) id: string, @Body() dto: MarkPaidDto) {
    return toPaymentDto(await this.service.markPaid(id, dto.paymentMethod));
  }

  @Post('generate-month')
  @Permission('payments.create')
  generateMonth(@Body() dto: GenerateMonthDto) {
    return this.service.generateMonth(dto.billingMonth);
  }

  @Post()
  @Permission('payments.create')
  @AuditLog({ entityType: 'payment', action: 'create', describe: describe('Created') })
  async create(@Body() dto: CreatePaymentDto) {
    return toPaymentDto(await this.service.create(dto as never));
  }

  @Patch(':id')
  @Permission('payments.update')
  @AuditLog({ entityType: 'payment', action: 'update', describe: describe('Updated') })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePaymentDto) {
    return toPaymentDto(await this.service.update(id, dto as never));
  }

  @Delete(':id')
  @Permission('payments.delete')
  @AuditLog({ entityType: 'payment', action: 'delete', describe: describe('Deleted') })
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    return toPaymentDto(await this.service.remove(id));
  }
}
