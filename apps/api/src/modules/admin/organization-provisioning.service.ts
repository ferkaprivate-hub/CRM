import { ConflictException, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { normalizePhone } from '@edu/core';
import type { Language, OrgType } from '@edu/contracts';
import { Admin, Organization, Role, Settings, User } from '../../database/entities';
import { defaultRoles } from '../roles/default-roles';
import { PasswordService } from '../auth/password.service';
import { DEFAULT_PAYMENT_METHODS } from '../settings/settings.service';
import { EskizService, type SmsResult } from '../integrations/sms/eskiz.service';
import { msg, translate } from '../../common/i18n';

export interface NewOrganization {
  orgName: string;
  orgType: OrgType;
  /** The director: the person who runs it, and its one unrestricted account. */
  fullName: string;
  position: string | null;
  phone: string;
  /** The language they start in and get the SMS in; null = never chosen (SMS in English). */
  language: Language | null;
}

export interface ProvisionedOrganization {
  organization: Organization;
  user: User;
  tempPassword: string;
}

/**
 * Brings a new customer organization into being — from an approved
 * registration or, on the platform owner's word, straight from a CRM lead.
 * One place, so both paths make exactly the same thing: the organization, its
 * director with a one-time password, the default roles and the settings row.
 */
@Injectable()
export class OrganizationProvisioningService {
  constructor(
    private readonly passwords: PasswordService,
    private readonly sms: EskizService,
  ) {}

  /** Runs inside the caller's transaction, so a failure anywhere leaves nothing behind. */
  async create(manager: EntityManager, input: NewOrganization): Promise<ProvisionedOrganization> {
    // Phone uniqueness spans users and admins; no constraint can cover both.
    const phone = normalizePhone(input.phone);
    const [existingUser, existingAdmin] = await Promise.all([
      manager.getRepository(User).findOne({ where: { phone } }),
      manager.getRepository(Admin).findOne({ where: { phone } }),
    ]);
    if (existingUser || existingAdmin) {
      throw new ConflictException(msg('account.phoneTaken'));
    }

    const organization = await manager.getRepository(Organization).save(
      manager.getRepository(Organization).create({
        name: input.orgName,
        type: input.orgType,
        phone,
        status: 'active',
      }),
    );

    const tempPassword = this.passwords.generateTempPassword();
    const user = await manager.getRepository(User).save(
      manager.getRepository(User).create({
        organizationId: organization.id,
        phone,
        fullName: input.fullName,
        position: input.position,
        role: 'admin',
        // The one unrestricted account, and the one who hands out roles.
        isDirector: true,
        passwordHash: await this.passwords.hash(tempPassword),
        status: 'active',
        mustChangePassword: true,
        language: input.language,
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

    return { organization, user, tempPassword };
  }

  /** After COMMIT only: an SMS must never announce an account a rollback took away. */
  sendWelcome(created: ProvisionedOrganization, language: Language | null): Promise<SmsResult> {
    return this.sms.send(
      created.user.phone,
      translate(language ?? 'en', 'sms.approved', {
        org: created.organization.name,
        phone: created.user.phone,
        password: created.tempPassword,
      }),
    );
  }
}
