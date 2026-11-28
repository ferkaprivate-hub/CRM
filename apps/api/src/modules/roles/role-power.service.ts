import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { TenantContext } from '../../common/tenant/tenant-context';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Role, User } from '../../database/entities';
import { msg } from '../../common/i18n';

interface Power {
  id: string | null;
  all: boolean;
  permissions: Set<string>;
}

/**
 * "No stronger than your own" (the owner's decision of 2026-11-26).
 *
 * Holding "edit staff" used to mean handing out any role — "Full access"
 * included, to yourself. Now a person may give only a role whose permissions
 * are all ones they hold, never change their own role, and edit, disable or
 * reset the password of only someone whose role is no stronger than theirs.
 * The director holds everything, so the director is above everyone; nobody
 * but the director touches the director.
 *
 * Used for staff and for teacher sign-ins alike, since both are accounts with
 * a role.
 */
@Injectable()
export class RolePowerService {
  private readonly users;
  private readonly roles;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly tenant: TenantContext,
  ) {
    this.users = repos.forEntity(User);
    this.roles = repos.forEntity(Role);
  }

  private async actor(): Promise<Power> {
    const id = this.tenant.store?.actorId ?? null;
    const user = id ? await this.users.findOneById(id, { relations: { assignedRole: true } }) : null;
    if (!user) return { id, all: false, permissions: new Set() };
    if (user.isDirector) return { id, all: true, permissions: new Set() };
    return { id, all: false, permissions: new Set(user.assignedRole?.permissions ?? []) };
  }

  private within(permissions: readonly string[], power: Power): boolean {
    return power.all || permissions.every((p) => power.permissions.has(p));
  }

  /** The role exists here and is no stronger than the caller's own. */
  async assertMayGive(roleId: string): Promise<Role> {
    const role = await this.roles.findOneById(roleId);
    if (!role) throw new NotFoundException(msg('notFound.role'));
    if (!this.within(role.permissions, await this.actor())) {
      throw new ForbiddenException(msg('role.strongerThanYours', { role: role.name }));
    }
    return role;
  }

  /** The caller may manage this account: not the director, not someone stronger. */
  async assertMayManage(target: User): Promise<void> {
    const power = await this.actor();
    if (target.isDirector) {
      if (power.id === target.id) return;
      throw new ForbiddenException(msg('role.directorProtected'));
    }
    if (power.all || power.id === target.id) return;
    const role = target.roleId ? await this.roles.findOneById(target.roleId) : null;
    if (role && !this.within(role.permissions, power)) {
      throw new ForbiddenException(msg('role.personStronger'));
    }
  }

  /** Nobody changes their own role — not even to a weaker one by mistake. */
  assertNotSelf(target: User): void {
    if (this.tenant.store?.actorId === target.id) throw new ForbiddenException(msg('role.notYourOwn'));
  }
}
