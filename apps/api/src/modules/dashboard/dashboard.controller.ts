import { Controller, Get, Query } from '@nestjs/common';
import type { DashboardSummaryDto } from '@edu/contracts';
import { Permission } from '../../common/decorators/access.decorator';
import { DashboardService } from './dashboard.service';
import { DashboardQueryDto, RevenueTrendQueryDto } from './dto/dashboard-query.dto';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly service: DashboardService) {}

  @Get('summary')
  @Permission('dashboard.view')
  summary(@Query() query: DashboardQueryDto): Promise<DashboardSummaryDto> {
    return this.service.summary(query.officeId);
  }

  @Get('revenue-trend')
  @Permission('dashboard.view')
  revenueTrend(@Query() query: RevenueTrendQueryDto) {
    return this.service.revenueTrend(query.months, query.officeId);
  }
}
