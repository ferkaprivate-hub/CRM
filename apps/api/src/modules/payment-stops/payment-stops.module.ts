import { Global, Module } from '@nestjs/common';
import { CoursesModule } from '../courses/courses.module';
import { PaymentStopsController, PaymentStopsSettingsController } from './payment-stops.controller';
import { PaymentStopsReader } from './payment-stops.reader';
import { PaymentStopsService } from './payment-stops.service';
import { PaymentStopsSweep } from './payment-stops.sweep';

/**
 * Global, like the finance module: whatever can clear a debt (payments,
 * discounts, enrolments, groups, schedules, registers, the billing switch) has
 * to say so, and the register, the tasks and the 21:00 close have to know who
 * is stopped.
 */
@Global()
@Module({
  imports: [CoursesModule],
  controllers: [PaymentStopsController, PaymentStopsSettingsController],
  providers: [PaymentStopsReader, PaymentStopsService, PaymentStopsSweep],
  exports: [PaymentStopsReader, PaymentStopsService],
})
export class PaymentStopsModule {}
