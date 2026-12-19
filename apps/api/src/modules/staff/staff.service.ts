import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { normalizePhone } from '@edu/core';
import type { Paginated } from '@edu/contracts';
import { paginate, type PaginationQueryDto } from '../../common/dto/pagination.dto';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Admin, User } from '../../database/entities';
import { PasswordService } from '../auth/password.service';
import { RefreshTokenService } from '../auth/refresh-token.service';
import { assertSafePassword } from '../auth/password-rules';
import { RolePowerService } from '../roles/role-power.service';
import type { CreateStaffDto, UpdateStaffDto } from './dto/staff.dto';
import { msg } from '../../common/i18n';
import { In } from 'typeorm';

@Injectable()
export class StaffService {
  private readonly repo;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly passwords: PasswordService,
    private readonly refreshTokens: RefreshTokenService,
    private readonly power: RolePowerService,
    /**
     * Phone uniqueness spans `users` and `admins`, and no database constraint
     * can cover two tables — so the check runs here, on the connection that can
     * see across organizations.
     */
    @InjectDataSource('admin') private readonly adminDataSource: DataSource,
  ) {
    this.repo = repos.forEntity(User);
  }

  private async assertPhoneAvailable(phone: string, exceptUserId?: string): Promise<void> {
    const existingUser = await this.adminDataSource
      .getRepository(User)
      .findOne({ where: { phone } });
    if (existingUser && existingUser.id !== exceptUserId) {
      throw new ConflictException(msg('account.phoneTaken'));
    }

    const existingAdmin = await this.adminDataSource
      .getRepository(Admin)
      .findOne({ where: { phone } });
    if (existingAdmin) {
      throw new ConflictException(msg('account.phoneTaken'));
    }
  }

  async list(query: PaginationQueryDto): Promise<Paginated<User>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const [items, total] = await this.repo.findAndCount({
      // Teacher sign-ins belong to the Teachers page.
      where: { role: In(['admin', 'member']) },
      relations: { office: true, assignedRole: true },
      // The id settles two people with one name, so paging neither repeats nor skips anyone.
      order: { fullName: 'ASC', id: 'ASC' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    });
    return paginate(items, total, page, pageSize);
  }

  async findOne(id: string): Promise<User> {
    const user = await this.repo.findOneById(id, { relations: { office: true, assignedRole: true } });
    if (!user || user.role === 'teacher') throw new NotFoundException(msg('notFound.staff'));
    return user;
  }

  /**
   * Creates a real, loginable account.
   *
   * The pre-rewrite screen inserted a `profiles` row with no backing auth user,
   * so every staff member it created was permanently unable to sign in. There
   * is no longer a way to express that state: credentials and profile are one
   * row.
   *
   * The generated password is returned once, in this response, and never
   * stored in plaintext anywhere.
   */
  async create(dto: CreateStaffDto): Promise<{ user: User; tempPassword: string }> {
    const phone = normalizePhone(dto.phone);
    await this.assertPhoneAvailable(phone);
    // No role stronger than the person adding them holds.
    await this.power.assertMayGive(dto.roleId);
    if (dto.password) assertSafePassword(dto.password, phone);

    const tempPassword = dto.password ?? this.passwords.generateTempPassword();
    const user = await this.repo.save(
      this.repo.create({
        phone,
        fullName: dto.fullName,
        email: dto.email ?? null,
        position: dto.position ?? null,
        role: 'member',
        roleId: dto.roleId,
        officeId: dto.officeId ?? null,
        status: 'active',
        passwordHash: await this.passwords.hash(tempPassword),
        // They chose nothing; they should replace what we generated.
        mustChangePassword: !dto.password,
      }),
    );

    return { user: await this.findOne(user.id), tempPassword };
  }

  /**
   * Editing, disabling or resetting the password of someone is allowed only
   * when their role is no stronger than yours (`RolePowerService`). The
   * director's account is the director's alone: editing their phone, or making
   * them a new password and reading it, would hand over the whole organization.
   */
  async update(id: string, dto: UpdateStaffDto): Promise<User> {
    const existing = await this.findOne(id);
    await this.power.assertMayManage(existing);
    if (dto.roleId !== undefined) {
      // The director is unrestricted by definition; giving them a role would
      // either do nothing or, worse, look as if it limited them.
      if (existing.isDirector) throw new ConflictException(msg('role.directorHasNone'));
      if (dto.roleId !== existing.roleId) {
        this.power.assertNotSelf(existing);
        if (dto.roleId) await this.power.assertMayGive(dto.roleId);
      }
    }
    if (existing.isDirector && dto.status === 'disabled') {
      throw new ConflictException(msg('role.directorCannotBeDisabled'));
    }

    if (dto.phone) {
      const phone = normalizePhone(dto.phone);
      if (phone !== existing.phone) await this.assertPhoneAvailable(phone, id);
      await this.repo.update(id, { phone } as Partial<User>);
    }

    const { phone: _phone, ...rest } = dto;
    if (Object.keys(rest).length > 0) {
      await this.repo.update(id, rest as Partial<User>);
    }

    // Disabling someone must end their sessions immediately, not whenever their
    // 15-minute access token happens to expire.
    if (dto.status === 'disabled') {
      await this.updateAndRevoke(id, {});
    }

    return this.findOne(id);
  }

  /**
   * Soft delete: disable and revoke rather than remove the row.
   *
   * A hard delete would cascade through `action_logs`, erasing the audit trail
   * of everything that person ever did.
   */
  async remove(id: string): Promise<User> {
    const user = await this.findOne(id);
    if (user.isDirector) throw new ConflictException(msg('role.directorCannotBeDisabled'));
    await this.power.assertMayManage(user);
    await this.updateAndRevoke(id, { status: 'disabled' } as Partial<User>);
    return { ...user, status: 'disabled' } as User;
  }

  async resetPassword(id: string): Promise<{ user: User; tempPassword: string }> {
    const user = await this.findOne(id);
    await this.power.assertMayManage(user);
    const tempPassword = this.passwords.generateTempPassword();
    await this.updateAndRevoke(id, {
      passwordHash: await this.passwords.hash(tempPassword),
      mustChangePassword: true,
    } as Partial<User>);
    return { user, tempPassword };
  }

  /**
   * Update a user and end their live sessions in the same breath.
   *
   * The `token_version` bump rides on this statement rather than following on
   * the admin connection. The tenant write runs inside the request's
   * transaction and holds the row lock; a second connection updating the same
   * row would wait for a transaction that is itself waiting for that query.
   * Postgres sees no deadlock — one side is merely idle in transaction — so
   * the request hangs until the client gives up, holding a pool connection.
   *
   * Refresh tokens are a different table the transaction has not touched, so
   * revoking those afterwards is safe.
   */
  private async updateAndRevoke(userId: string, patch: Partial<User>): Promise<void> {
    await this.repo.update(userId, {
      ...patch,
      tokenVersion: () => '"token_version" + 1',
    } as unknown as Partial<User>);
    await this.refreshTokens.revokeAllForActor('user', userId);
  }
}
