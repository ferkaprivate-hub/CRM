import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ALL_PLATFORM_PERMISSIONS, normalizePermissions, type RoleDto } from '@edu/contracts';
import { msg } from '../../common/i18n';
import { Admin, AdminRole } from '../../database/entities';
import type { RoleBodyDto, UpdateRoleBodyDto } from './dto/roles.dto';

/**
 * The platform team's roles. Platform data, so the admin connection — there
 * is no tenant to scope to, and the tenant role has no access to the table.
 */
@Injectable()
export class AdminRolesService {
  constructor(@InjectDataSource('admin') private readonly ds: DataSource) {}

  private get roles() {
    return this.ds.getRepository(AdminRole);
  }

  private async counts(): Promise<Map<string, number>> {
    const rows = await this.ds.query<{ id: string; n: string }[]>(
      `SELECT "admin_role_id" AS id, count(*) AS n FROM "admins" WHERE "admin_role_id" IS NOT NULL GROUP BY 1`,
    );
    return new Map(rows.map((r) => [r.id, Number(r.n)]));
  }

  private toDto(r: AdminRole, memberCount: number): RoleDto {
    return { id: r.id, name: r.name, permissions: r.permissions ?? [], code: null, memberCount, createdAt: r.createdAt.toISOString() };
  }

  async list(): Promise<RoleDto[]> {
    const [rows, counts] = await Promise.all([this.roles.find({ order: { name: 'ASC' } }), this.counts()]);
    return rows.map((r) => this.toDto(r, counts.get(r.id) ?? 0));
  }

  private async assertNameFree(name: string, exceptId?: string): Promise<void> {
    const clash = await this.roles.createQueryBuilder('r').where('lower(r.name) = lower(:name)', { name }).getOne();
    if (clash && clash.id !== exceptId) throw new ConflictException(msg('role.nameTaken'));
  }

  async create(dto: RoleBodyDto): Promise<RoleDto> {
    await this.assertNameFree(dto.name);
    const saved = await this.roles.save(
      this.roles.create({ name: dto.name, permissions: normalizePermissions(dto.permissions, ALL_PLATFORM_PERMISSIONS) }),
    );
    return this.toDto(saved, 0);
  }

  async update(id: string, dto: UpdateRoleBodyDto): Promise<RoleDto> {
    const role = await this.roles.findOne({ where: { id } });
    if (!role) throw new NotFoundException(msg('notFound.role'));
    if (dto.name !== undefined) {
      await this.assertNameFree(dto.name, id);
      role.name = dto.name;
    }
    if (dto.permissions !== undefined) role.permissions = normalizePermissions(dto.permissions, ALL_PLATFORM_PERMISSIONS);
    await this.roles.save(role);
    return this.toDto(role, (await this.counts()).get(id) ?? 0);
  }

  async remove(id: string): Promise<void> {
    const role = await this.roles.findOne({ where: { id } });
    if (!role) throw new NotFoundException(msg('notFound.role'));
    const holders = await this.ds.getRepository(Admin).count({ where: { adminRoleId: id } });
    if (holders > 0) throw new ConflictException(msg('role.inUse', { count: holders }));
    await this.roles.delete(id);
  }

  async exists(id: string): Promise<boolean> {
    return this.roles.exist({ where: { id } });
  }
}
