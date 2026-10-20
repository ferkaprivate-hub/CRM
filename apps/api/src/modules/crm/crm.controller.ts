import {
  Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query, UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PlatformAdminGuard } from '../../common/guards/platform-admin.guard';
import { PlatformPermissionOf } from '../../common/decorators/access.decorator';
import type { AuthenticatedPrincipal } from '../auth/jwt.types';
import { CrmService } from './crm.service';
import {
  CampaignDto, CreateCommentDto, CreateMemberDto, CreateOrganizationFromLeadDto, LeadListQueryDto, ReorderStatusesDto, SetMemberRoleDto, SetMemberStatusDto,
  StatusDto, UpdateCampaignDto, UpdateLeadDto, UpdateStatusDto,
} from './dto/crm.dto';
import { TeamService } from './team.service';

/**
 * The platform CRM, under /api/crm.
 *
 * Every route needs a platform account; the ones that shape the pipeline —
 * statuses, campaigns, the team, deleting a lead — also need the owner. What a
 * *member* may see of a lead is decided in the service, because it depends on
 * the row.
 */
@UseGuards(PlatformAdminGuard)
@Controller('crm')
export class CrmController {
  constructor(
    private readonly crm: CrmService,
    private readonly team: TeamService,
  ) {}

  // ── Statuses: anyone signed in may read them, only the owner shapes them ──

  @PlatformPermissionOf('crm.view')
  @Get('statuses')
  statuses(@CurrentUser() who: AuthenticatedPrincipal) {
    return this.crm.listStatuses(who);
  }

  @PlatformPermissionOf('crm.statuses')
  @Post('statuses')
  createStatus(@Body() dto: StatusDto) {
    return this.crm.createStatus(dto);
  }

  // Declared before `statuses/:id` so "order" is not read as an id.
  @PlatformPermissionOf('crm.statuses')
  @Put('statuses/order')
  reorderStatuses(@Body() dto: ReorderStatusesDto, @CurrentUser() who: AuthenticatedPrincipal) {
    return this.crm.reorderStatuses(dto.ids, who);
  }

  @PlatformPermissionOf('crm.statuses')
  @Patch('statuses/:id')
  updateStatus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateStatusDto, @CurrentUser() who: AuthenticatedPrincipal) {
    return this.crm.updateStatus(id, dto, who);
  }

  @PlatformPermissionOf('crm.statuses')
  @Delete('statuses/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  removeStatus(@Param('id', ParseUUIDPipe) id: string) {
    return this.crm.removeStatus(id);
  }

  // ── Campaigns ────────────────────────────────────────────────────────────

  @PlatformPermissionOf('crm.view')
  @Get('campaigns')
  campaigns(@CurrentUser() who: AuthenticatedPrincipal) {
    return this.crm.listCampaigns(who);
  }

  @PlatformPermissionOf('crm.campaigns')
  @Post('campaigns')
  createCampaign(@Body() dto: CampaignDto) {
    return this.crm.createCampaign(dto);
  }

  @PlatformPermissionOf('crm.campaigns')
  @Patch('campaigns/:id')
  updateCampaign(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCampaignDto, @CurrentUser() who: AuthenticatedPrincipal) {
    return this.crm.updateCampaign(id, dto, who);
  }

  @PlatformPermissionOf('crm.campaigns')
  @Delete('campaigns/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  removeCampaign(@Param('id', ParseUUIDPipe) id: string) {
    return this.crm.removeCampaign(id);
  }

  // ── Leads ────────────────────────────────────────────────────────────────

  @PlatformPermissionOf('crm.view')
  @Get('leads')
  leads(@Query() query: LeadListQueryDto, @CurrentUser() who: AuthenticatedPrincipal) {
    return this.crm.listLeads(query, who);
  }

  @PlatformPermissionOf('crm.view')
  @Get('leads/:id')
  lead(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() who: AuthenticatedPrincipal) {
    return this.crm.getLead(id, who);
  }

  @PlatformPermissionOf('crm.update', 'crm.assign')
  @Patch('leads/:id')
  updateLead(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLeadDto,
    @CurrentUser() who: AuthenticatedPrincipal,
  ) {
    return this.crm.updateLead(id, dto, who);
  }

  @PlatformPermissionOf('crm.delete')
  @Delete('leads/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeLead(@Param('id', ParseUUIDPipe) id: string) {
    await this.crm.removeLead(id);
  }

  /**
   * Turn a lead into a customer organization. No permission is declared on
   * purpose: an undeclared platform route is the owner's alone, so no role —
   * however much of the CRM it opens — can ever be given this.
   */
  @Post('leads/:id/organization')
  createOrganization(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateOrganizationFromLeadDto) {
    return this.crm.createOrganization(id, dto);
  }

  @PlatformPermissionOf('crm.comment')
  @Post('leads/:id/comments')
  comment(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateCommentDto,
    @CurrentUser() who: AuthenticatedPrincipal,
  ) {
    return this.crm.addComment(id, dto.body, who);
  }

  // ── Team ─────────────────────────────────────────────────────────────────

  @PlatformPermissionOf('team.view', 'crm.assign', 'crm.viewAll')
  @Get('team')
  members() {
    return this.team.list();
  }

  @PlatformPermissionOf('team.create')
  @Post('team')
  addMember(@Body() dto: CreateMemberDto) {
    return this.team.create(dto);
  }

  @PlatformPermissionOf('team.update')
  @Patch('team/:id/status')
  setMemberStatus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetMemberStatusDto) {
    return this.team.setStatus(id, dto.status);
  }

  @PlatformPermissionOf('team.update')
  @Patch('team/:id/role')
  setMemberRole(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetMemberRoleDto) {
    return this.team.setRole(id, dto.roleId);
  }

  @PlatformPermissionOf('team.update')
  @Post('team/:id/reset-password')
  resetMemberPassword(@Param('id', ParseUUIDPipe) id: string) {
    return this.team.resetPassword(id);
  }
}
