import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource } from 'typeorm';
import { normalizePhone } from '@edu/core';
import type { TeacherAccountResultDto, UserStatus } from '@edu/contracts';
import { msg } from '../../common/i18n';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import { Admin, Role, Teacher, User } from '../../database/entities';
import { PasswordService } from '../auth/password.service';
import { RefreshTokenService } from '../auth/refresh-token.service';
import { RolePowerService } from '../roles/role-power.service';
import { TeachersService } from './teachers.service';

/**
 * A teacher's own sign-in.
 *
 * The account is an ordinary `users` row with role `teacher`, linked from the
 * teacher record. That role is what the services key off: whatever menus its
 * permissions open, a teacher works only with their own groups, and at a school
 * with the classes and subjects assigned to them.
 */
@Injectable()
export class TeacherAccountsService {
  private readonly users: TenantRepository<User>;
  private readonly teachersRepo: TenantRepository<Teacher>;
  private readonly roles: TenantRepository<Role>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly teachers: TeachersService,
    private readonly passwords: PasswordService,
    private readonly refreshTokens: RefreshTokenService,
    private readonly power: RolePowerService,
    /** Phone uniqueness spans every organization and the admins table. */
    @InjectDataSource('admin') private readonly adminDataSource: DataSource,
  ) {
    this.users = repos.forEntity(User);
    this.teachersRepo = repos.forEntity(Teacher);
    this.roles = repos.forEntity(Role);
  }

  /**
   * The role a new teacher sign-in gets: the one asked for, or the
   * organization's built-in Teacher role. One that deleted it must say which
   * role to use.
   */
  private async roleFor(roleId?: string): Promise<string> {
    const role = roleId
      ? await this.roles.findOneById(roleId)
      : await this.roles.findOne({ where: { code: 'teacher' } });
    if (!role) throw new BadRequestException(msg(roleId ? 'notFound.role' : 'role.required'));
    // A teacher sign-in is an account like any other: no role stronger than the
    // caller's own, or "teachers.accounts" would hand out "Full access".
    await this.power.assertMayGive(role.id);
    return role.id;
  }

  async create(teacherId: string, phoneOverride?: string, roleId?: string): Promise<TeacherAccountResultDto> {
    const teacher = await this.teachers.findOne(teacherId);
    if (teacher.userId) throw new ConflictException(msg('school.teacherHasLogin'));

    const rawPhone = phoneOverride ?? teacher.phone;
    if (!rawPhone) throw new BadRequestException(msg('school.teacherNeedsPhone'));
    const phone = normalizePhone(rawPhone);

    const [takenByUser, takenByAdmin] = await Promise.all([
      this.adminDataSource.getRepository(User).findOne({ where: { phone } }),
      this.adminDataSource.getRepository(Admin).findOne({ where: { phone } }),
    ]);
    if (takenByUser || takenByAdmin) throw new ConflictException(msg('account.phoneTaken'));

    const assignedRoleId = await this.roleFor(roleId);
    const tempPassword = this.passwords.generateTempPassword();
    const user = await this.users.save(
      this.users.create({
        phone,
        fullName: `${teacher.firstName} ${teacher.lastName}`.trim(),
        email: teacher.email ?? null,
        position: null,
        role: 'teacher',
        roleId: assignedRoleId,
        status: 'active',
        passwordHash: await this.passwords.hash(tempPassword),
        mustChangePassword: true,
      }),
    );
    await this.teachersRepo.update(teacher.id, { userId: user.id } as Partial<Teacher>);
    // Keep the teacher's contact number in step with the login.
    if (!teacher.phone) await this.teachersRepo.update(teacher.id, { phone } as Partial<Teacher>);

    return { teacherId: teacher.id, phone, tempPassword };
  }

  async resetPassword(teacherId: string): Promise<TeacherAccountResultDto> {
    const user = await this.requireAccount(teacherId);
    await this.power.assertMayManage(user);
    const tempPassword = this.passwords.generateTempPassword();
    await this.updateAndRevoke(user.id, {
      passwordHash: await this.passwords.hash(tempPassword),
      mustChangePassword: true,
    } as Partial<User>);
    return { teacherId, phone: user.phone, tempPassword };
  }

  async setStatus(teacherId: string, status: UserStatus): Promise<void> {
    const user = await this.requireAccount(teacherId);
    await this.power.assertMayManage(user);
    // Disabling must end live sessions now, not when the access token expires.
    if (status === 'disabled') {
      await this.updateAndRevoke(user.id, { status } as Partial<User>);
    } else {
      await this.users.update(user.id, { status } as Partial<User>);
    }
  }

  private async requireAccount(teacherId: string): Promise<User> {
    const teacher = await this.teachers.findOne(teacherId);
    const user = teacher.userId ? await this.users.findOneById(teacher.userId) : null;
    if (!user) throw new BadRequestException(msg('school.teacherNoLogin'));
    return user;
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
    await this.users.update(userId, {
      ...patch,
      tokenVersion: () => '"token_version" + 1',
    } as unknown as Partial<User>);
    await this.refreshTokens.revokeAllForActor('user', userId);
  }
}
