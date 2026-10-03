import {
  Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query, UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PlatformAdminGuard } from '../../common/guards/platform-admin.guard';
import { PlatformOwnerGuard } from '../../common/guards/platform-owner.guard';
import type { AuthenticatedPrincipal } from '../auth/jwt.types';
import { CrmService } from './crm.service';
import {
  CampaignDto, CreateCommentDto, CreateMemberDto, LeadListQueryDto, ReorderStatusesDto, SetMemberStatusDto,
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

  @Get('statuses')
  statuses() {
    return this.crm.listStatuses();
  }

  @UseGuards(PlatformOwnerGuard)
  @Post('statuses')
  createStatus(@Body() dto: StatusDto) {
    return this.crm.createStatus(dto);
  }

  // Declared before `statuses/:id` so "order" is not read as an id.
  @UseGuards(PlatformOwnerGuard)
  @Put('statuses/order')
  reorderStatuses(@Body() dto: ReorderStatusesDto) {
    return this.crm.reorderStatuses(dto.ids);
  }

  @UseGuards(PlatformOwnerGuard)
  @Patch('statuses/:id')
  updateStatus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateStatusDto) {
    return this.crm.updateStatus(id, dto);
  }

  @UseGuards(PlatformOwnerGuard)
  @Delete('statuses/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  removeStatus(@Param('id', ParseUUIDPipe) id: string) {
    return this.crm.removeStatus(id);
  }

  // ── Campaigns ────────────────────────────────────────────────────────────

  @UseGuards(PlatformOwnerGuard)
  @Get('campaigns')
  campaigns() {
    return this.crm.listCampaigns();
  }

  @UseGuards(PlatformOwnerGuard)
  @Post('campaigns')
  createCampaign(@Body() dto: CampaignDto) {
    return this.crm.createCampaign(dto);
  }

  @UseGuards(PlatformOwnerGuard)
  @Patch('campaigns/:id')
  updateCampaign(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCampaignDto) {
    return this.crm.updateCampaign(id, dto);
  }

  @UseGuards(PlatformOwnerGuard)
  @Delete('campaigns/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  removeCampaign(@Param('id', ParseUUIDPipe) id: string) {
    return this.crm.removeCampaign(id);
  }

  // ── Leads ────────────────────────────────────────────────────────────────

  @Get('leads')
  leads(@Query() query: LeadListQueryDto, @CurrentUser() who: AuthenticatedPrincipal) {
    return this.crm.listLeads(query, who);
  }

  @Get('leads/:id')
  lead(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() who: AuthenticatedPrincipal) {
    return this.crm.getLead(id, who);
  }

  @Patch('leads/:id')
  updateLead(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLeadDto,
    @CurrentUser() who: AuthenticatedPrincipal,
  ) {
    return this.crm.updateLead(id, dto, who);
  }

  @UseGuards(PlatformOwnerGuard)
  @Delete('leads/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeLead(@Param('id', ParseUUIDPipe) id: string) {
    await this.crm.removeLead(id);
  }

  @Post('leads/:id/comments')
  comment(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateCommentDto,
    @CurrentUser() who: AuthenticatedPrincipal,
  ) {
    return this.crm.addComment(id, dto.body, who);
  }

  // ── Team ─────────────────────────────────────────────────────────────────

  @UseGuards(PlatformOwnerGuard)
  @Get('team')
  members() {
    return this.team.list();
  }

  @UseGuards(PlatformOwnerGuard)
  @Post('team')
  addMember(@Body() dto: CreateMemberDto) {
    return this.team.create(dto);
  }

  @UseGuards(PlatformOwnerGuard)
  @Patch('team/:id/status')
  setMemberStatus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetMemberStatusDto) {
    return this.team.setStatus(id, dto.status);
  }

  @UseGuards(PlatformOwnerGuard)
  @Post('team/:id/reset-password')
  resetMemberPassword(@Param('id', ParseUUIDPipe) id: string) {
    return this.team.resetPassword(id);
  }
}
