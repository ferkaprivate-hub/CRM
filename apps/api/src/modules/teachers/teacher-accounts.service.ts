import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource } from 'typeorm';
import { normalizePhone } from '@edu/core';
import type { TeacherAccountResultDto, UserStatus } from '@edu/contracts';
import { msg } from '../../common/i18n';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import { Admin, Teacher, User } from '../../database/entities';
import { PasswordService } from '../auth/password.service';
import { RefreshTokenService } from '../auth/refresh-token.service';
import { TeachersService } from './teachers.service';

/**
 * A teacher's own sign-in (private schools).
 *
 * The account is an ordinary `users` row with role `teacher`, linked from the
 * teacher record. The role is what the access guard and the school services
 * key off: a teacher reaches only routes opened to teachers, and inside those
 * only the classes and subjects assigned to them.
 */
@Injectable()
export class TeacherAccountsService {
  private readonly users: TenantRepository<User>;
  private readonly teachersRepo: TenantRepository<Teacher>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly teachers: TeachersService,
    private readonly passwords: PasswordService,
    private readonly refreshTokens: RefreshTokenService,
    /** Phone uniqueness spans every organization and the admins table. */
    @InjectDataSource('admin') private readonly adminDataSource: DataSource,
  ) {
    this.users = repos.forEntity(User);
    this.teachersRepo = repos.forEntity(Teacher);
  }

  async create(teacherId: string, phoneOverride?: string): Promise<TeacherAccountResultDto> {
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

    const tempPassword = this.passwords.generateTempPassword();
    const user = await this.users.save(
      this.users.create({
        phone,
        fullName: `${teacher.firstName} ${teacher.lastName}`.trim(),
        email: teacher.email ?? null,
        position: null,
        role: 'teacher',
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
    const tempPassword = this.passwords.generateTempPassword();
    await this.users.update(user.id, {
      passwordHash: await this.passwords.hash(tempPassword),
      mustChangePassword: true,
    } as Partial<User>);
    await this.revokeSessions(user.id);
    return { teacherId, phone: user.phone, tempPassword };
  }

  async setStatus(teacherId: string, status: UserStatus): Promise<void> {
    const user = await this.requireAccount(teacherId);
    await this.users.update(user.id, { status } as Partial<User>);
    // Disabling must end live sessions now, not when the access token expires.
    if (status === 'disabled') await this.revokeSessions(user.id);
  }

  private async requireAccount(teacherId: string): Promise<User> {
    const teacher = await this.teachers.findOne(teacherId);
    const user = teacher.userId ? await this.users.findOneById(teacher.userId) : null;
    if (!user) throw new BadRequestException(msg('school.teacherNoLogin'));
    return user;
  }

  private async revokeSessions(userId: string): Promise<void> {
    await this.adminDataSource.getRepository(User).increment({ id: userId }, 'tokenVersion', 1);
    await this.refreshTokens.revokeAllForActor('user', userId);
  }
}
