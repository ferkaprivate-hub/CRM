import { Body, Controller, Get, Put, Query } from '@nestjs/common';
import { IsIn } from 'class-validator';
import { BILLING_TYPES, type BillingType } from '@edu/contracts';
import { CentreOnly, Permission } from '../../common/decorators/access.decorator';
import { AuditLog } from '../../common/audit/audit.decorator';
import { PaymentStopsService } from '../payment-stops/payment-stops.service';
import { PaymentTimelineService } from './payment-timeline.service';

export class BillingTypeDto {
  @IsIn(BILLING_TYPES)
  billingType: BillingType;
}

const NAMES: Record<BillingType, string> = { monthly: 'Oylik (monthly)', daily: 'Kunlik (by lessons)' };

/**
 * Settings → Funksiyalar: Oylik or Kunlik for the whole course centre.
 *
 * Its own permission (`settings.billing`), not `settings.update`, because a
 * switch works every student's recorded months out again. The screen asks for
 * the preview first, so the person sees how many months will change before
 * they confirm.
 */
@Controller('settings/billing-type')
@CentreOnly()
export class BillingTypeController {
  constructor(
    private readonly timelines: PaymentTimelineService,
    private readonly stops: PaymentStopsService,
  ) {}

  @Get('preview')
  @Permission('settings.billing')
  preview(@Query() query: BillingTypeDto) {
    return this.timelines.previewBillingType(query.billingType);
  }

  @Put()
  @Permission('settings.billing')
  @AuditLog({
    entityType: 'settings',
    action: 'billing_type',
    describe: (r: { from: BillingType; billingType: BillingType; months: number; students: number }) => ({
      entityId: null,
      entityName: 'Settings',
      description: `Switched billing from ${NAMES[r.from]} to ${NAMES[r.billingType]}; ${r.months} recorded months worked out again`,
      metadata: { from: r.from, to: r.billingType, months: r.months, students: r.students },
    }),
  })
  async update(@Body() dto: BillingTypeDto) {
    const switched = await this.timelines.switchBillingType(dto.billingType);
    // The months worked out again can leave a stopped student owing nothing late.
    await this.stops.refresh();
    return switched;
  }
}
