import { Controller, DefaultValuePipe, Get, ParseIntPipe, Query } from '@nestjs/common';
import { DashboardService } from './dashboard.service';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly service: DashboardService) {}

  @Get('summary')
  summary() {
    return this.service.summary();
  }

  @Get('revenue-trend')
  revenueTrend(@Query('months', new DefaultValuePipe(6), ParseIntPipe) months: number) {
    return this.service.revenueTrend(Math.min(Math.max(months, 1), 24));
  }
}
