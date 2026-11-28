import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  ALL_ORG_PERMISSIONS,
  CENTRE_ONLY_PERMISSIONS,
  normalizePermissions,
  SCHOOL_MENUS,
  type RoleDto,
  type RoleMemberDto,
} from '@edu/contracts';
import { TenantContext } from '../../common/tenant/tenant-context';
import { msg } from '../../common/i18n';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import { Role, User } from '../../database/entities';
import type { RoleBodyDto, UpdateRoleBodyDto } from './dto/roles.dto';

/**
 * An organization's roles, managed by its director.
 *
 * Tenant-scoped like everything else in an organization. Permissions are
 * cleaned on the way in (`normalizePermissions`): unknown strings and actions
 * whose menu is not viewable are dropped, so a role can never say "may delete
 * students" while being unable to see them.
 *
 * What someone may do is read from their role on every request, so an edit
 * here applies at once — there is nothing to re-issue and no session to end.
 */
@Injectable()
export class RolesService {
  private readonly roles: TenantRepository<Role>;
  private readonly users: TenantRepository<User>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly tenant: TenantContext,
  ) {
    this.roles = repos.forEntity(Role);
    this.users = repos.forEntity(User);
  }

  private async memberCounts(): Promise<Map<string, number>> {
    const rows = await this.users
      .createQueryBuilder('u')
      .select('u.roleId', 'roleId')
      .addSelect('COUNT(*)', 'n')
      .andWhere('u.roleId IS NOT NULL')
      .groupBy('u.roleId')
      .getRawMany<{ roleId: string; n: string }>();
    return new Map(rows.map((r) => [r.roleId, Number(r.n)]));
  }

  private toDto(r: Role, memberCount: number): RoleDto {
    return {
      id: r.id,
      name: r.name,
      permissions: r.permissions ?? [],
      code: r.code,
      memberCount,
      createdAt: r.createdAt.toISOString(),
    };
  }

  async list(): Promise<RoleDto[]> {
    const [rows, counts] = await Promise.all([this.roles.find({ order: { name: 'ASC' } }), this.memberCounts()]);
    return rows.map((r) => this.toDto(r, counts.get(r.id) ?? 0));
  }

  /**
   * The permissions this kind of organization has. A centre's role carrying
   * school menus (or a school's carrying centre-only actions) did nothing but
   * look as if it did; they are dropped on save, as the editor already hides them.
   */
  private knownHere(): readonly string[] {
    const school = this.tenant.store?.orgType === 'private_school';
    const schoolMenus: readonly string[] = SCHOOL_MENUS;
    const centreOnly: readonly string[] = CENTRE_ONLY_PERMISSIONS;
    return ALL_ORG_PERMISSIONS.filter((p) =>
      school ? !centreOnly.includes(p) : !schoolMenus.includes(p.split('.')[0]),
    );
  }

  private async assertNameFree(name: string, exceptId?: string): Promise<void> {
    const clash = await this.roles
      .createQueryBuilder('r')
      .andWhere('lower(r.name) = lower(:name)', { name })
      .getOne();
    if (clash && clash.id !== exceptId) throw new ConflictException(msg('role.nameTaken'));
  }

  async create(dto: RoleBodyDto): Promise<RoleDto> {
    await this.assertNameFree(dto.name);
    const saved = await this.roles.save(
      this.roles.create({
        name: dto.name,
        code: null,
        permissions: normalizePermissions(dto.permissions, this.knownHere()),
      }),
    );
    return this.toDto(saved, 0);
  }

  async update(id: string, dto: UpdateRoleBodyDto): Promise<RoleDto> {
    const role = await this.roles.findOneById(id);
    if (!role) throw new NotFoundException(msg('notFound.role'));
    if (dto.name !== undefined) {
      await this.assertNameFree(dto.name, id);
      role.name = dto.name;
    }
    if (dto.permissions !== undefined) {
      role.permissions = normalizePermissions(dto.permissions, this.knownHere());
    }
    await this.roles.save(role);
    return this.toDto(role, (await this.memberCounts()).get(id) ?? 0);
  }

  async remove(id: string): Promise<void> {
    const role = await this.roles.findOneById(id);
    if (!role) throw new NotFoundException(msg('notFound.role'));
    const holders = await this.users.count({ where: { roleId: id } });
    // The foreign key would refuse it anyway; this says why in a sentence.
    if (holders > 0) throw new ConflictException(msg('role.inUse', { count: holders }));
    await this.roles.delete(id);
  }

  /** Everybody who signs in to this organization, with the role they hold. */
  async people(): Promise<RoleMemberDto[]> {
    const users = await this.users.find({ relations: { assignedRole: true }, order: { fullName: 'ASC' } });
    return users.map((u) => ({
      id: u.id,
      fullName: u.fullName,
      phone: u.phone,
      kind: u.isDirector ? 'director' : u.role === 'teacher' ? 'teacher' : 'staff',
      roleId: u.roleId,
      roleName: u.assignedRole?.name ?? null,
      status: u.status,
    }));
  }

  async assign(userId: string, roleId: string): Promise<RoleMemberDto[]> {
    const user = await this.users.findOneById(userId);
    if (!user) throw new NotFoundException(msg('notFound.staff'));
    if (user.isDirector) throw new ConflictException(msg('role.directorHasNone'));
    if (!(await this.roles.findOneById(roleId))) throw new NotFoundException(msg('notFound.role'));
    await this.users.update(userId, { roleId } as Partial<User>);
    return this.people();
  }
}
