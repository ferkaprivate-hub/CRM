import { Module } from '@nestjs/common';
import { DebtorsModule } from '../debtors/debtors.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

@Module({
  imports: [DebtorsModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
