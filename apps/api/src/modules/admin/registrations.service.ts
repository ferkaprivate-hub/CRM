import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In, type EntityManager } from 'typeorm';
import { normalizePhone } from '@edu/core';
import type { Paginated, RegistrationStatus } from '@edu/contracts';
import { paginate } from '../../common/dto/pagination.dto';
import { Admin, Organization, RegistrationRequest, User } from '../../database/entities';
import { RefreshTokenService } from '../auth/refresh-token.service';
import { newRegistrationMessage } from '../integrations/telegram/leads-group.messages';
import { TelegramService } from '../integrations/telegram/telegram.service';
import { OrganizationProvisioningService } from './organization-provisioning.service';
import type { CreateRegistrationDto } from './dto/registration.dto';
import { msg } from '../../common/i18n';

export interface ApprovalResult {
  organization: Organization;
  user: User;
  /**
   * Shown once, then gone. Never written to the database — the old schema kept
   * it in `registration_requests.temp_password` in plaintext, indefinitely.
   */
  tempPassword: string;
  sms: { status: string; error?: string };
}

@Injectable()
export class RegistrationsService {
  private readonly logger = new Logger(RegistrationsService.name);

  constructor(
    // Registrations exist before any organization does, and approval writes
    // across tenants, so this runs on the admin connection rather than the
    // tenant-scoped one.
    @InjectDataSource('admin') private readonly ds: DataSource,
    private readonly refreshTokens: RefreshTokenService,
    private readonly provisioning: OrganizationProvisioningService,
    private readonly telegram: TelegramService,
  ) {}

  /**
   * Public submission. The leads group hears of it too, like an advert lead,
   * once the row is saved and without waiting: an outage at Telegram must not
   * make someone who has just signed up see an error. `site` is the address
   * the form was on, named in the message.
   */
  async create(dto: CreateRegistrationDto, site = ''): Promise<RegistrationRequest> {
    const phone = normalizePhone(dto.phone);
    const repo = this.ds.getRepository(RegistrationRequest);

    const pending = await repo.findOne({ where: { phone, status: 'pending' } });
    if (pending) {
      throw new ConflictException(msg('registration.pendingExists'));
    }

    const saved = await repo.save(
      repo.create({
        orgType: dto.orgType,
        fullName: dto.fullName,
        phone,
        position: dto.position ?? null,
        orgName: dto.orgName,
        language: dto.language ?? null,
        status: 'pending',
      }),
    );
    void this.telegram
      .sendToLeadsGroup(newRegistrationMessage(saved, site))
      .catch((error: Error) => this.logger.warn(`New-registration announcement failed: ${error.message}`));
    return saved;
  }

  async list(
    status: RegistrationStatus | undefined,
    page = 1,
    pageSize = 25,
  ): Promise<Paginated<RegistrationRequest & { phoneHasAccount: boolean }>> {
    const [items, total] = await this.ds.getRepository(RegistrationRequest).findAndCount({
      where: status ? { status } : {},
      order: { createdAt: 'DESC' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    });
    // The public form accepts a phone that already has an account — telling a
    // stranger so would reveal who uses EduWay — and the owner sees it here
    // before pressing approve (the owner's decision of 2026-11-26).
    const phones = [...new Set(items.map((i) => i.phone))];
    const [users, admins] = phones.length
      ? await Promise.all([
          this.ds.getRepository(User).find({ where: { phone: In(phones) }, select: { id: true, phone: true } }),
          this.ds.getRepository(Admin).find({ where: { phone: In(phones) }, select: { id: true, phone: true } }),
        ])
      : [[], []];
    const taken = new Set([...users, ...admins].map((x) => x.phone));
    const flagged = items.map((i) => Object.assign(i, { phoneHasAccount: i.status === 'pending' && taken.has(i.phone) }));
    return paginate(flagged, total, page, pageSize);
  }

  /**
   * Approve a request: create the organization, its first admin user and its
   * settings, and mark the request reviewed — all or nothing.
   *
   * The pre-rewrite version was a saga across four separate calls with
   * compensating deletes, and it read `status === 'approved'` as a guard
   * *outside* any lock, so two quick clicks both passed the check and created
   * two organizations. Here the row is taken with SELECT ... FOR UPDATE inside
   * a transaction: the second caller blocks, then sees `approved` and gets a
   * 409. There is nothing to compensate because nothing partially commits.
   *
   * The SMS is sent strictly AFTER commit. Sending inside the transaction would
   * let a gateway timeout roll back an account that the user has already been
   * told about.
   */
  async approve(id: string, adminId: string): Promise<ApprovalResult> {
    const result = await this.ds.transaction(async (manager: EntityManager) => {
      // FOR UPDATE serializes concurrent approvals of the same request.
      const request = await manager
        .getRepository(RegistrationRequest)
        .createQueryBuilder('r')
        .setLock('pessimistic_write')
        .where('r.id = :id', { id })
        .getOne();

      if (!request) throw new NotFoundException(msg('notFound.registration'));
      if (request.status === 'approved') {
        throw new ConflictException(msg('registration.alreadyApproved'));
      }
      if (request.status === 'rejected') {
        throw new ConflictException(msg('registration.rejectedCannotApprove'));
      }

      const { organization, user, tempPassword } = await this.provisioning.create(manager, {
        orgName: request.orgName,
        orgType: request.orgType,
        fullName: request.fullName,
        position: request.position,
        phone: request.phone,
        // The person chose this language on the form, so start them in it.
        language: request.language,
      });

      await manager.getRepository(RegistrationRequest).update(request.id, {
        status: 'approved',
        organizationId: organization.id,
        createdUserId: user.id,
        reviewedByAdminId: adminId,
        reviewedAt: new Date(),
      });

      return { organization, user, tempPassword, request };
    });

    // ── Post-commit only ──────────────────────────────────────────────────
    // Requests filed before the language column existed keep the English they
    // would have got; every new one carries the form's language.
    const sms = await this.provisioning.sendWelcome(result, result.request.language);

    await this.ds
      .getRepository(RegistrationRequest)
      .update(id, { smsStatus: sms.status, smsError: sms.error ?? null })
      .catch((error) => this.logger.warn(`Could not record SMS status: ${error.message}`));

    return {
      organization: result.organization,
      user: result.user,
      tempPassword: result.tempPassword,
      sms,
    };
  }

  async reject(id: string, adminId: string, reason?: string): Promise<RegistrationRequest> {
    return this.ds.transaction(async (manager) => {
      const repo = manager.getRepository(RegistrationRequest);
      const request = await repo
        .createQueryBuilder('r')
        .setLock('pessimistic_write')
        .where('r.id = :id', { id })
        .getOne();

      if (!request) throw new NotFoundException(msg('notFound.registration'));
      if (request.status !== 'pending') {
        throw new ConflictException(
          msg(
            request.status === 'approved'
              ? 'registration.alreadyApproved'
              : 'registration.alreadyRejected',
          ),
        );
      }

      await repo.update(id, {
        status: 'rejected',
        reviewedByAdminId: adminId,
        reviewedAt: new Date(),
        rejectionReason: reason ?? null,
      });
      return { ...request, status: 'rejected' as const };
    });
  }
}
