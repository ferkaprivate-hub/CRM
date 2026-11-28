import { Global, Module } from '@nestjs/common';
import { ClockService } from '../../common/services/clock.service';
import { BillingTypeController } from './billing-type.controller';
import { BillingTypeService } from './billing-type.service';
import { PaymentTimelineService } from './payment-timeline.service';
import { TimelineInputLoader } from './timeline-input.loader';

/**
 * Global because the timeline is consumed by students, courses, payments,
 * debtors and the dashboard alike — every one of them has to agree on what a
 * month costs.
 */
@Global()
@Module({
  controllers: [BillingTypeController],
  providers: [ClockService, BillingTypeService, TimelineInputLoader, PaymentTimelineService],
  exports: [ClockService, BillingTypeService, TimelineInputLoader, PaymentTimelineService],
})
export class FinanceModule {}
