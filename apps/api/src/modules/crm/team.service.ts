import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { normalizePhone } from '@edu/core';
import type { AdminMemberDto } from '@edu/contracts';
import { msg } from '../../common/i18n';
import { Admin, AdminRole, User } from '../../database/entities';
import { PasswordService } from '../auth/password.service';
import { RefreshTokenService } from '../auth/refresh-token.service';
import type { CreateMemberDto } from './dto/crm.dto';

/**
 * The people who can sign in to the platform dashboard.
 *
 * A member is created by the owner and handed a one-time password, shown once
 * and never stored — the same way an approved organization's first account is.
 * Members are disabled rather than deleted: their comments and the leads they
 * worked stay attributable, and nothing has to be reassigned in a hurry.
 *
 * Only members are ever changed here. The owner's own account is not edited
 * through a screen the owner could lock themselves out of.
 */
@Injectable()
export class TeamService {
  constructor(
    @InjectDataSource('admin') private readonly ds: DataSource,
    private readonly passwords: PasswordService,
    private readonly refreshTokens: RefreshTokenService,
  ) {}

  private get admins() {
    return this.ds.getRepository(Admin);
  }

  private toDto(a: Admin, roleNames: Map<string, string>): AdminMemberDto {
    return {
      id: a.id,
      fullName: a.fullName,
      phone: a.phone,
      role: a.role,
      roleId: a.adminRoleId,
      roleName: a.adminRoleId ? (roleNames.get(a.adminRoleId) ?? null) : null,
      status: a.status === 'disabled' ? 'disabled' : 'active',
      lastLoginAt: a.lastLoginAt ? a.lastLoginAt.toISOString() : null,
      createdAt: a.createdAt.toISOString(),
    };
  }

  private async roleNames(): Promise<Map<string, string>> {
    const roles = await this.ds.getRepository(AdminRole).find();
    return new Map(roles.map((r) => [r.id, r.name]));
  }

  private async assertRole(roleId: string): Promise<void> {
    if (!(await this.ds.getRepository(AdminRole).exist({ where: { id: roleId } }))) {
      throw new NotFoundException(msg('notFound.role'));
    }
  }

  private async dto(id: string): Promise<AdminMemberDto> {
    return this.toDto((await this.admins.findOne({ where: { id } }))!, await this.roleNames());
  }

  async list(): Promise<AdminMemberDto[]> {
    const [rows, names] = await Promise.all([this.admins.find({ order: { role: 'ASC', fullName: 'ASC' } }), this.roleNames()]);
    return rows.map((a) => this.toDto(a, names));
  }

  async setRole(id: string, roleId: string): Promise<AdminMemberDto> {
    await this.member(id);
    await this.assertRole(roleId);
    await this.admins.update(id, { adminRoleId: roleId });
    return this.dto(id);
  }

  async create(dto: CreateMemberDto): Promise<{ member: AdminMemberDto; tempPassword: string }> {
    const phone = normalizePhone(dto.phone);
    // Phone uniqueness spans users and admins; no constraint can cover both.
    const [user, admin] = await Promise.all([
      this.ds.getRepository(User).findOne({ where: { phone } }),
      this.admins.findOne({ where: { phone } }),
    ]);
    if (user || admin) throw new ConflictException(msg('account.phoneTaken'));
    await this.assertRole(dto.roleId);

    const tempPassword = this.passwords.generateTempPassword();
    const saved = await this.admins.save(
      this.admins.create({
        phone,
        fullName: dto.fullName,
        passwordHash: await this.passwords.hash(tempPassword),
        role: 'crm_member',
        adminRoleId: dto.roleId,
        status: 'active',
      }),
    );
    return { member: await this.dto(saved.id), tempPassword };
  }

  private async member(id: string): Promise<Admin> {
    const admin = await this.admins.findOne({ where: { id } });
    if (!admin) throw new NotFoundException(msg('notFound.teamMember'));
    if (admin.role !== 'crm_member') throw new ForbiddenException(msg('crm.ownerNotEditable'));
    return admin;
  }

  /** Kills every live session, so a disabled or reset account is out at once. */
  private async endSessions(admin: Admin): Promise<void> {
    await this.admins.update(admin.id, { tokenVersion: admin.tokenVersion + 1 });
    await this.refreshTokens.revokeAllForActor('admin', admin.id);
  }

  async setStatus(id: string, status: 'active' | 'disabled'): Promise<AdminMemberDto> {
    const admin = await this.member(id);
    await this.admins.update(id, { status });
    if (status === 'disabled') await this.endSessions(admin);
    return this.dto(id);
  }

  async resetPassword(id: string): Promise<{ tempPassword: string }> {
    const admin = await this.member(id);
    const tempPassword = this.passwords.generateTempPassword();
    await this.admins.update(id, { passwordHash: await this.passwords.hash(tempPassword) });
    await this.endSessions(admin);
    return { tempPassword };
  }
}
