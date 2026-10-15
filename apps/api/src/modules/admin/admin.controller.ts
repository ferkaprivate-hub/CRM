import {
  Body, Controller, Get, Param, ParseIntPipe, ParseUUIDPipe, Patch, Post, Query, UseGuards,
  DefaultValuePipe,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PlatformAdminGuard } from '../../common/guards/platform-admin.guard';
import { PlatformPermissionOf } from '../../common/decorators/access.decorator';
import type { AuthenticatedPrincipal } from '../auth/jwt.types';
import { OrganizationListQueryDto, UpdateOrganizationDto } from './dto/organization.dto';
import { RegistrationListQueryDto, RejectRegistrationDto } from './dto/registration.dto';
import { AdminOrganizationsService } from './organizations.service';
import { RegistrationsService } from './registrations.service';

/**
 * Everything under /api/admin. The guard asserts the caller's actor
 * discriminator is 'admin', so an organization token cannot reach these routes
 * even though it is perfectly valid elsewhere.
 */
@UseGuards(PlatformAdminGuard)
@Controller('admin')
export class AdminController {
  constructor(
    private readonly registrations: RegistrationsService,
    private readonly organizations: AdminOrganizationsService,
  ) {}

  @PlatformPermissionOf('overview.view')
  @Get('stats')
  stats() {
    return this.organizations.platformStats();
  }

  @PlatformPermissionOf('overview.view', 'analytics.view')
  @Get('analytics/visits')
  visits(@Query('days', new DefaultValuePipe(7), ParseIntPipe) days: number) {
    return this.organizations.visitAnalytics(Math.min(Math.max(days, 1), 90));
  }

  @PlatformPermissionOf('overview.view', 'requests.view', 'analytics.view')
  @Get('registrations')
  listRegistrations(@Query() query: RegistrationListQueryDto) {
    return this.registrations.list(query.status, query.page, query.pageSize);
  }

  @PlatformPermissionOf('requests.approve')
  @Post('registrations/:id/approve')
  approve(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() admin: AuthenticatedPrincipal) {
    return this.registrations.approve(id, admin.id);
  }

  @PlatformPermissionOf('requests.approve')
  @Post('registrations/:id/reject')
  reject(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() admin: AuthenticatedPrincipal,
    @Body() dto: RejectRegistrationDto,
  ) {
    return this.registrations.reject(id, admin.id, dto.reason);
  }

  @PlatformPermissionOf('overview.view', 'organizations.view')
  @Get('organizations')
  listOrganizations(@Query() query: OrganizationListQueryDto) {
    return this.organizations.list(query);
  }

  @PlatformPermissionOf('organizations.view')
  @Get('organizations/:id')
  findOrganization(@Param('id', ParseUUIDPipe) id: string) {
    return this.organizations.findOne(id);
  }

  @PlatformPermissionOf('organizations.update')
  @Patch('organizations/:id')
  updateOrganization(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateOrganizationDto,
  ) {
    return this.organizations.update(id, dto);
  }
}
