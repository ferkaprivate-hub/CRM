import { Permission } from '../../common/decorators/access.decorator';
import { Controller, DefaultValuePipe, Get, ParseIntPipe, Query } from '@nestjs/common';
import { DashboardService } from './dashboard.service';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly service: DashboardService) {}

  @Get('summary')
  @Permission('dashboard.view')
  summary(@Query('officeId') officeId?: string) {
    // Empty string comes through as a query param when the UI shows
    // "All Offices"; treat it as no filter rather than as an id.
    return this.service.summary(officeId || undefined);
  }

  @Get('revenue-trend')
  @Permission('dashboard.view')
  revenueTrend(@Query('months', new DefaultValuePipe(6), ParseIntPipe) months: number) {
    return this.service.revenueTrend(Math.min(Math.max(months, 1), 24));
  }
}
