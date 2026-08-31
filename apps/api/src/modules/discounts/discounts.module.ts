import { Module } from '@nestjs/common';
import { DiscountsController, StudentDiscountsController } from './discounts.controller';
import { DiscountsService, StudentDiscountsService } from './discounts.service';

@Module({
  controllers: [DiscountsController, StudentDiscountsController],
  providers: [DiscountsService, StudentDiscountsService],
  exports: [DiscountsService, StudentDiscountsService],
})
export class DiscountsModule {}
