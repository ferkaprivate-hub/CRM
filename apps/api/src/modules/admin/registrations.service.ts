import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import { normalizePhone } from '@edu/core';
import type { Paginated, RegistrationStatus } from '@edu/contracts';
import { paginate } from '../../common/dto/pagination.dto';
import { Admin, Organization, RegistrationRequest, Role, Settings, User } from '../../database/entities';
import { defaultRoles } from '../roles/default-roles';
import { PasswordService } from '../auth/password.service';
import { RefreshTokenService } from '../auth/refresh-token.service';
import { DEFAULT_PAYMENT_METHODS } from '../settings/settings.service';
import { EskizService } from '../integrations/sms/eskiz.service';
import type { CreateRegistrationDto } from './dto/registration.dto';
import { msg, translate } from '../../common/i18n';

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
    private readonly passwords: PasswordService,
    private readonly refreshTokens: RefreshTokenService,
    private readonly sms: EskizService,
  ) {}

  /** Public submission. */
  async create(dto: CreateRegistrationDto): Promise<RegistrationRequest> {
    const phone = normalizePhone(dto.phone);
    const repo = this.ds.getRepository(RegistrationRequest);

    const pending = await repo.findOne({ where: { phone, status: 'pending' } });
    if (pending) {
      throw new ConflictException(msg('registration.pendingExists'));
    }

    return repo.save(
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
  }

  async list(
    status: RegistrationStatus | undefined,
    page = 1,
    pageSize = 25,
  ): Promise<Paginated<RegistrationRequest>> {
    const [items, total] = await this.ds.getRepository(RegistrationRequest).findAndCount({
      where: status ? { status } : {},
      order: { createdAt: 'DESC' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    });
    return paginate(items, total, page, pageSize);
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

      // Phone uniqueness spans users and admins; no constraint can cover both.
      const phone = normalizePhone(request.phone);
      const [existingUser, existingAdmin] = await Promise.all([
        manager.getRepository(User).findOne({ where: { phone } }),
        manager.getRepository(Admin).findOne({ where: { phone } }),
      ]);
      if (existingUser || existingAdmin) {
        throw new ConflictException(msg('account.phoneTaken'));
      }

      const organization = await manager.getRepository(Organization).save(
        manager.getRepository(Organization).create({
          name: request.orgName,
          type: request.orgType,
          phone,
          status: 'active',
        }),
      );

      const tempPassword = this.passwords.generateTempPassword();
      const user = await manager.getRepository(User).save(
        manager.getRepository(User).create({
          organizationId: organization.id,
          phone,
          fullName: request.fullName,
          position: request.position,
          role: 'admin',
          // The person whose registration this is runs the organization: the
          // one unrestricted account, and the one who hands out roles.
          isDirector: true,
          passwordHash: await this.passwords.hash(tempPassword),
          status: 'active',
          mustChangePassword: true,
          // The person chose this language on the form, so start them in it.
          language: request.language,
        }),
      );

      // The same starting roles every existing organization got on upgrade.
      await manager.getRepository(Role).save(
        defaultRoles(organization.type).map((r) => manager.getRepository(Role).create({ ...r, organizationId: organization.id })),
      );

      await manager.getRepository(Settings).save(
        manager.getRepository(Settings).create({
          organizationId: organization.id,
          paymentMethods: DEFAULT_PAYMENT_METHODS,
          groupLevels: [],
          subjects: [],
        }),
      );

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
    const sms = await this.sms.send(
      result.user.phone,
      // Requests filed before the language column existed keep the English
      // they would have got; every new one carries the form's language.
      translate(result.request.language ?? 'en', 'sms.approved', {
        org: result.organization.name,
        phone: result.user.phone,
        password: result.tempPassword,
      }),
    );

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
