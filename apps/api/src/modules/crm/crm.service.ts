import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In, MoreThan, type SelectQueryBuilder } from 'typeorm';
import { normalizePhone } from '@edu/core';
import { can } from '@edu/contracts';
import type {
  CreateOrganizationFromLeadResult,
  LeadCampaignDto,
  LeadCommentDto,
  LeadDetailDto,
  LeadDto,
  LeadStatusDto,
  Paginated,
} from '@edu/contracts';
import { escapeLike, paginate } from '../../common/dto/pagination.dto';
import { msg } from '../../common/i18n';
import { Admin, AdminRole, Lead, LeadCampaign, LeadComment, LeadStatus } from '../../database/entities';
import { TelegramService } from '../integrations/telegram/telegram.service';
import { NotificationsService } from '../notifications/notifications.service';
import { OrganizationProvisioningService } from '../admin/organization-provisioning.service';
import type { AuthenticatedPrincipal } from '../auth/jwt.types';
import type {
  CampaignDto,
  CreateOrganizationFromLeadDto,
  LeadListQueryDto,
  PublicLeadDto,
  StatusDto,
  UpdateCampaignDto,
  UpdateLeadDto,
  UpdateStatusDto,
} from './dto/crm.dto';

/** A repeat of the same phone inside this window is a double-tap, not a new lead. */
const REPEAT_WINDOW_MS = 10 * 60 * 1000;

/** No O/0 or I/l/1: the code ends up in links people read out and retype. */
const CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

const ORG_LABEL = { private_school: 'Private school', course_center: 'Course centre' } as const;

/**
 * The platform's sales pipeline.
 *
 * On the **admin** connection throughout: leads belong to no organization, so
 * there is no tenant to scope to, and the application role has no access to
 * these tables at all (see the migration).
 *
 * Who sees what is decided here and not in the controller, because it depends
 * on the row: the owner sees every lead, a CRM member only the ones handed to
 * them. A lead somebody else holds is answered with "not found" rather than
 * "forbidden" — a member has no business learning how many other leads exist.
 */
@Injectable()
export class CrmService {
  private readonly log = new Logger(CrmService.name);

  constructor(
    @InjectDataSource('admin') private readonly ds: DataSource,
    private readonly notifications: NotificationsService,
    private readonly telegram: TelegramService,
    private readonly provisioning: OrganizationProvisioningService,
  ) {}

  private get statuses() {
    return this.ds.getRepository(LeadStatus);
  }
  private get campaigns() {
    return this.ds.getRepository(LeadCampaign);
  }
  private get leads() {
    return this.ds.getRepository(Lead);
  }
  private get comments() {
    return this.ds.getRepository(LeadComment);
  }
  private get admins() {
    return this.ds.getRepository(Admin);
  }

  /**
   * "See everyone's leads": the owner, or a role with `crm.viewAll`. Without it
   * a person sees only the leads assigned to them.
   */
  private seesAll(who: AuthenticatedPrincipal): boolean {
    return can(who.grants, 'crm.viewAll');
  }

  // ── Statuses ────────────────────────────────────────────────────────────

  async listStatuses(who: AuthenticatedPrincipal): Promise<LeadStatusDto[]> {
    const rows = await this.statuses.find({ order: { position: 'ASC', createdAt: 'ASC' } });
    const counts = await this.countBy('status_id', who);
    return rows.map((s) => ({
      id: s.id,
      name: s.name,
      color: s.color,
      position: s.position,
      isDefault: s.isDefault,
      leadCount: counts.get(s.id) ?? 0,
    }));
  }

  /**
   * Leads per status or campaign, counting only the leads this person may see:
   * a count is a window onto the list, and without `crm.viewAll` the list is
   * their own leads — the whole pipeline's numbers would say what they can't.
   */
  private async countBy(column: 'status_id' | 'campaign_id', who: AuthenticatedPrincipal): Promise<Map<string, number>> {
    const mine = !this.seesAll(who);
    const rows = await this.ds.query<{ id: string | null; n: string }[]>(
      `SELECT "${column}" AS id, count(*) AS n FROM "leads"
        WHERE "${column}" IS NOT NULL${mine ? ' AND "assignee_id" = $1' : ''}
        GROUP BY "${column}"`,
      mine ? [who.id] : [],
    );
    return new Map(rows.filter((r) => r.id).map((r) => [r.id!, Number(r.n)]));
  }

  private async assertStatusNameFree(name: string, exceptId?: string): Promise<void> {
    const rows = await this.statuses
      .createQueryBuilder('s')
      .where('lower(s.name) = lower(:name)', { name })
      .getMany();
    if (rows.some((r) => r.id !== exceptId)) throw new ConflictException(msg('crm.statusNameTaken'));
  }

  async createStatus(dto: StatusDto): Promise<LeadStatusDto> {
    await this.assertStatusNameFree(dto.name);
    const created = await this.ds.transaction(async (m) => {
      const repo = m.getRepository(LeadStatus);
      const last = await repo.createQueryBuilder('s').select('MAX(s.position)', 'max').getRawOne<{ max: number | null }>();
      // The one-default index would refuse a second default, so the old one is
      // cleared first and both changes commit together.
      if (dto.isDefault) await repo.update({ isDefault: true }, { isDefault: false });
      const total = await repo.count();
      return repo.save(
        repo.create({
          name: dto.name,
          color: dto.color,
          position: (last?.max ?? -1) + 1,
          // The first status ever created has to be the default, or a new lead
          // would have nowhere to start.
          isDefault: dto.isDefault === true || total === 0,
        }),
      );
    });
    return { ...created, leadCount: 0 };
  }

  async updateStatus(id: string, dto: UpdateStatusDto, who: AuthenticatedPrincipal): Promise<LeadStatusDto> {
    const status = await this.statuses.findOne({ where: { id } });
    if (!status) throw new NotFoundException(msg('notFound.leadStatus'));
    if (dto.name !== undefined) await this.assertStatusNameFree(dto.name, id);

    await this.ds.transaction(async (m) => {
      const repo = m.getRepository(LeadStatus);
      // Only "make this the default" is honoured. Turning the default off would
      // leave none; the way to move it is to make another status the default.
      if (dto.isDefault === true && !status.isDefault) {
        await repo.update({ isDefault: true }, { isDefault: false });
        status.isDefault = true;
      }
      if (dto.name !== undefined) status.name = dto.name;
      if (dto.color !== undefined) status.color = dto.color;
      await repo.save(status);
    });
    const counts = await this.countBy('status_id', who);
    return { ...status, leadCount: counts.get(id) ?? 0 };
  }

  async removeStatus(id: string): Promise<void> {
    const status = await this.statuses.findOne({ where: { id } });
    if (!status) throw new NotFoundException(msg('notFound.leadStatus'));
    if (status.isDefault) throw new ConflictException(msg('crm.statusIsDefault'));
    const inUse = await this.leads.count({ where: { statusId: id } });
    if (inUse > 0) throw new ConflictException(msg('crm.statusInUse', { count: inUse }));
    await this.statuses.delete(id);
  }

  async reorderStatuses(ids: string[], who: AuthenticatedPrincipal): Promise<LeadStatusDto[]> {
    const all = await this.statuses.find();
    const known = new Set(all.map((s) => s.id));
    // Exactly the statuses that exist, each once: a partial list would leave
    // the rest with positions that clash with the new ones.
    if (ids.length !== known.size || ids.some((id) => !known.has(id))) {
      throw new BadRequestException(msg('crm.reorderMismatch'));
    }
    await this.ds.transaction(async (m) => {
      for (const [position, id] of ids.entries()) {
        await m.getRepository(LeadStatus).update(id, { position });
      }
    });
    return this.listStatuses(who);
  }

  // ── Campaigns ───────────────────────────────────────────────────────────

  async listCampaigns(who: AuthenticatedPrincipal): Promise<LeadCampaignDto[]> {
    const rows = await this.campaigns.find({ order: { createdAt: 'DESC' } });
    const counts = await this.countBy('campaign_id', who);
    return rows.map((c) => this.toCampaign(c, counts.get(c.id) ?? 0));
  }

  private toCampaign(c: LeadCampaign, leadCount: number): LeadCampaignDto {
    return { id: c.id, name: c.name, source: c.source, code: c.code, leadCount, createdAt: c.createdAt.toISOString() };
  }

  async createCampaign(dto: CampaignDto): Promise<LeadCampaignDto> {
    // Eight characters of a 31-letter alphabet is ~850 billion codes; a
    // collision is theoretical, but the unique constraint is what decides, so
    // a few retries cost nothing.
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = Array.from(randomBytes(8), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
      if (await this.campaigns.exist({ where: { code } })) continue;
      const saved = await this.campaigns.save(
        this.campaigns.create({ name: dto.name, source: dto.source, code }),
      );
      return this.toCampaign(saved, 0);
    }
    throw new ConflictException(msg('crm.codeCollision'));
  }

  async updateCampaign(id: string, dto: UpdateCampaignDto, who: AuthenticatedPrincipal): Promise<LeadCampaignDto> {
    const campaign = await this.campaigns.findOne({ where: { id } });
    if (!campaign) throw new NotFoundException(msg('notFound.leadCampaign'));
    // The code is never edited: it is already printed in live adverts.
    if (dto.name !== undefined) campaign.name = dto.name;
    if (dto.source !== undefined) campaign.source = dto.source;
    await this.campaigns.save(campaign);
    const counts = await this.countBy('campaign_id', who);
    return this.toCampaign(campaign, counts.get(id) ?? 0);
  }

  async removeCampaign(id: string): Promise<void> {
    const result = await this.campaigns.delete(id);
    if (!result.affected) throw new NotFoundException(msg('notFound.leadCampaign'));
    // Its leads stay, with no campaign: they are people, not part of the advert.
  }

  // ── Leads ───────────────────────────────────────────────────────────────

  private leadQuery(): SelectQueryBuilder<Lead> {
    return this.leads
      .createQueryBuilder('l')
      .leftJoinAndSelect('l.status', 'status')
      .leftJoinAndSelect('l.assignee', 'assignee')
      .leftJoinAndSelect('l.campaign', 'campaign')
      .leftJoin('l.organization', 'org')
      .addSelect(['org.id', 'org.name']);
  }

  private toLead(l: Lead, commentCount: number): LeadDto {
    return {
      id: l.id,
      orgType: l.orgType,
      name: l.name,
      position: l.position,
      phone: l.phone,
      message: l.message,
      statusId: l.statusId,
      statusName: l.status.name,
      statusColor: l.status.color,
      assigneeId: l.assigneeId,
      assigneeName: l.assignee?.fullName ?? null,
      campaignId: l.campaignId,
      campaignName: l.campaign?.name ?? null,
      organizationId: l.organizationId,
      organizationName: l.organization?.name ?? null,
      commentCount,
      createdAt: l.createdAt.toISOString(),
      updatedAt: l.updatedAt.toISOString(),
    };
  }

  private async commentCounts(leadIds: string[]): Promise<Map<string, number>> {
    if (leadIds.length === 0) return new Map();
    const rows = await this.ds.query<{ lead_id: string; n: string }[]>(
      `SELECT "lead_id", count(*) AS n FROM "lead_comments" WHERE "lead_id" = ANY($1) GROUP BY "lead_id"`,
      [leadIds],
    );
    return new Map(rows.map((r) => [r.lead_id, Number(r.n)]));
  }

  async listLeads(query: LeadListQueryDto, who: AuthenticatedPrincipal): Promise<Paginated<LeadDto>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const qb = this.leadQuery().orderBy('l.createdAt', 'DESC');

    if (!this.seesAll(who)) {
      // Whatever the caller asked for, a member gets their own leads.
      qb.andWhere('l.assigneeId = :me', { me: who.id });
    } else if (query.assignee === 'none') {
      qb.andWhere('l.assigneeId IS NULL');
    } else if (query.assigneeId) {
      qb.andWhere('l.assigneeId = :assigneeId', { assigneeId: query.assigneeId });
    }
    if (query.statusId) qb.andWhere('l.statusId = :statusId', { statusId: query.statusId });
    if (query.campaignId) qb.andWhere('l.campaignId = :campaignId', { campaignId: query.campaignId });
    if (query.search?.trim()) {
      const term = `%${escapeLike(query.search.trim())}%`;
      qb.andWhere('(l.name ILIKE :term OR l.phone ILIKE :term OR l.message ILIKE :term OR l.position ILIKE :term)', { term });
    }

    const [rows, total] = await qb.skip((page - 1) * pageSize).take(pageSize).getManyAndCount();
    const counts = await this.commentCounts(rows.map((r) => r.id));
    return paginate(rows.map((r) => this.toLead(r, counts.get(r.id) ?? 0)), total, page, pageSize);
  }

  /** Loads a lead the caller is allowed to see, or answers not-found. */
  private async visibleLead(id: string, who: AuthenticatedPrincipal): Promise<Lead> {
    const lead = await this.leadQuery().where('l.id = :id', { id }).getOne();
    if (!lead || (!this.seesAll(who) && lead.assigneeId !== who.id)) {
      throw new NotFoundException(msg('notFound.lead'));
    }
    return lead;
  }

  async getLead(id: string, who: AuthenticatedPrincipal): Promise<LeadDetailDto> {
    return this.toDetail(await this.visibleLead(id, who));
  }

  private async toDetail(lead: Lead): Promise<LeadDetailDto> {
    const comments = await this.comments.find({ where: { leadId: lead.id }, order: { createdAt: 'ASC' } });
    return { ...this.toLead(lead, comments.length), comments: comments.map((c) => this.toComment(c)) };
  }

  /**
   * The end of the pipeline: the owner turns a lead into a customer
   * organization, made exactly as an approved registration makes one. The
   * lead row is locked first, so two clicks cannot make two organizations.
   * Owner only — the route declares no permission, so no role can reach it.
   */
  async createOrganization(id: string, dto: CreateOrganizationFromLeadDto): Promise<CreateOrganizationFromLeadResult> {
    const created = await this.ds.transaction(async (m) => {
      const lead = await m
        .getRepository(Lead)
        .createQueryBuilder('l')
        .setLock('pessimistic_write')
        .where('l.id = :id', { id })
        .getOne();
      if (!lead) throw new NotFoundException(msg('notFound.lead'));
      if (lead.organizationId) throw new ConflictException(msg('crm.leadHasOrganization'));

      const made = await this.provisioning.create(m, {
        orgName: dto.orgName,
        orgType: dto.orgType,
        fullName: dto.fullName,
        position: dto.position.trim() || null,
        phone: dto.phone,
        language: dto.language,
      });
      await m.getRepository(Lead).update(id, { organizationId: made.organization.id });
      return made;
    });

    // Post-commit only: the SMS must never announce an account a rollback took away.
    const sms = await this.provisioning.sendWelcome(created, dto.language);
    const lead = await this.leadQuery().where('l.id = :id', { id }).getOneOrFail();
    return {
      lead: await this.toDetail(lead),
      organizationId: created.organization.id,
      organizationName: created.organization.name,
      login: created.user.phone,
      tempPassword: created.tempPassword,
      sms,
    };
  }

  private toComment(c: LeadComment): LeadCommentDto {
    return {
      id: c.id,
      leadId: c.leadId,
      authorId: c.authorId,
      authorName: c.authorName,
      body: c.body,
      createdAt: c.createdAt.toISOString(),
    };
  }

  /**
   * Move a lead along, or hand it to somebody.
   *
   * Changing the status is `crm.update`; deciding who holds a lead is
   * `crm.assign`. Either is checked here as well as at the route, because the
   * route lets in anyone holding one of the two.
   */
  async updateLead(id: string, dto: UpdateLeadDto, who: AuthenticatedPrincipal): Promise<LeadDetailDto> {
    const lead = await this.visibleLead(id, who);
    const wantsAssign = dto.assigneeId !== undefined;
    if (wantsAssign && !can(who.grants, 'crm.assign')) throw new ForbiddenException(msg('crm.ownerOnlyAssign'));
    if (dto.statusId !== undefined && !can(who.grants, 'crm.update')) {
      throw new ForbiddenException(msg('auth.permissionDenied'));
    }

    const patch: Partial<Lead> = {};
    let newAssignee: Admin | null = null;

    if (dto.statusId !== undefined && dto.statusId !== lead.statusId) {
      const status = await this.statuses.findOne({ where: { id: dto.statusId } });
      if (!status) throw new NotFoundException(msg('notFound.leadStatus'));
      patch.statusId = status.id;
    }
    if (wantsAssign && dto.assigneeId !== lead.assigneeId) {
      if (dto.assigneeId) {
        newAssignee = await this.admins.findOne({ where: { id: dto.assigneeId } });
        if (!newAssignee || newAssignee.status !== 'active') {
          throw new BadRequestException(msg('crm.assigneeInvalid'));
        }
      }
      patch.assigneeId = dto.assigneeId ?? null;
    }

    if (Object.keys(patch).length > 0) await this.leads.update(id, patch);

    if (newAssignee && newAssignee.id !== who.id) {
      await this.notifications.create({
        actorType: 'admin',
        actorId: newAssignee.id,
        type: 'lead.assigned',
        title: msg('crm.assignedTitle').message,
        body: `${lead.name} · ${lead.phone}`,
        link: 'crm',
      });
    }
    return this.getLead(id, who);
  }

  async removeLead(id: string): Promise<{ name: string }> {
    const lead = await this.leads.findOne({ where: { id } });
    if (!lead) throw new NotFoundException(msg('notFound.lead'));
    await this.leads.delete(id);
    return { name: lead.name };
  }

  // ── Comments ────────────────────────────────────────────────────────────

  async addComment(id: string, body: string, who: AuthenticatedPrincipal): Promise<LeadCommentDto> {
    const lead = await this.visibleLead(id, who);
    const author = await this.admins.findOne({ where: { id: who.id } });
    const saved = await this.comments.save(
      this.comments.create({
        leadId: id,
        authorId: who.id,
        authorName: author?.fullName ?? 'Admin',
        body,
      }),
    );
    await this.leads.update(id, { updatedAt: new Date() });

    // Tell the other side. The assignee is told when the owner writes; the
    // owners are told when the assignee does. Nobody is told about their own.
    const recipients = new Set<string>();
    if (lead.assigneeId && lead.assigneeId !== who.id) recipients.add(lead.assigneeId);
    if (lead.assigneeId === who.id || !lead.assigneeId) {
      for (const owner of await this.activeOwners()) if (owner.id !== who.id) recipients.add(owner.id);
    }
    for (const actorId of recipients) {
      await this.notifications.create({
        actorType: 'admin',
        actorId,
        type: 'lead.comment',
        title: msg('crm.commentTitle', { name: saved.authorName }).message,
        body: `${lead.name}: ${body.slice(0, 200)}`,
        link: 'crm',
      });
    }
    return this.toComment(saved);
  }

  // ── Intake ──────────────────────────────────────────────────────────────

  /**
   * A lead from the public advert form.
   *
   * Never tells the submitter anything about why it was or was not kept: a
   * honeypot hit and a double-tap both read as success, so a script learns
   * nothing to work around. The notifications go out after the row is saved
   * and are not awaited — an outage at Telegram must not make a customer who
   * has just filled in a form see an error.
   */
  async intake(dto: PublicLeadDto): Promise<void> {
    if (dto.website && dto.website.trim() !== '') return;

    const phone = normalizePhone(dto.phone);
    const repeat = await this.leads.exist({
      where: { phone, createdAt: MoreThan(new Date(Date.now() - REPEAT_WINDOW_MS)) },
    });
    if (repeat) return;

    const code = dto.campaign?.trim().toLowerCase();
    const campaign = code ? await this.campaigns.findOne({ where: { code } }) : null;
    const start =
      (await this.statuses.findOne({ where: { isDefault: true } })) ??
      (await this.statuses.findOne({ where: {}, order: { position: 'ASC' } }));
    if (!start) throw new ConflictException(msg('crm.noStatuses'));

    const lead = await this.leads.save(
      this.leads.create({
        orgType: dto.orgType,
        name: dto.name,
        position: dto.position,
        phone,
        message: dto.message,
        statusId: start.id,
        campaignId: campaign?.id ?? null,
      }),
    );

    void this.announce(lead, campaign).catch((error: Error) =>
      this.log.warn(`New-lead announcement failed: ${error.message}`),
    );
  }

  /**
   * Who hears about every lead: the owner, and anyone whose role lets them see
   * everyone's leads. A member who sees only their own is told when one is
   * assigned to them, not when one arrives.
   */
  private async activeOwners(): Promise<Admin[]> {
    return this.admins
      .createQueryBuilder('a')
      .leftJoin(AdminRole, 'r', 'r.id = a.adminRoleId')
      .where('a.status = :active', { active: 'active' })
      .andWhere("(a.role = 'owner' OR 'crm.viewAll' = ANY(r.permissions))")
      .getMany();
  }

  private async announce(lead: Lead, campaign: LeadCampaign | null): Promise<void> {
    const owners = await this.activeOwners();
    await Promise.all(
      owners.map((o) =>
        this.notifications.create({
          actorType: 'admin',
          actorId: o.id,
          type: 'lead.new',
          title: msg('crm.newLeadTitle').message,
          body: `${lead.name} · ${ORG_LABEL[lead.orgType]} · ${lead.phone}`,
          link: 'crm',
        }),
      ),
    );

    const text =
      `New lead\n` +
      `Type: ${ORG_LABEL[lead.orgType]}\n` +
      `Name: ${lead.name}\n` +
      `Position: ${lead.position}\n` +
      `Phone: ${lead.phone}\n` +
      (campaign ? `Campaign: ${campaign.name} (${campaign.source})\n` : '') +
      `\n${lead.message}`;
    await this.telegram.sendToLeadsGroup(text);
  }

  /** Used by the team service to see who can be assigned. */
  async assignableAdmins(): Promise<Admin[]> {
    return this.admins.find({ where: { status: 'active', role: In(['owner', 'crm_member']) }, order: { fullName: 'ASC' } });
  }
}
