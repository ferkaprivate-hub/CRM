import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, ILike } from 'typeorm';
import type { OrgStatus, OrgType, Paginated } from '@edu/contracts';
import { escapeLike, paginate } from '../../common/dto/pagination.dto';
import { toNumber } from '../../database/transformers';
import { Course, Organization, PageVisit, Student, User } from '../../database/entities';
import { RefreshTokenService } from '../auth/refresh-token.service';
import { msg } from '../../common/i18n';

export interface OrganizationRow extends Organization {
  userCount: number;
  studentCount: number;
  courseCount: number;
}

@Injectable()
export class AdminOrganizationsService {
  constructor(
    @InjectDataSource('admin') private readonly ds: DataSource,
    private readonly refreshTokens: RefreshTokenService,
  ) {}

  /**
   * Paginated organization list with per-org counts.
   *
   * Counts come from grouped subqueries rather than a row-per-org loop, so the
   * cost does not grow with the number of organizations on the platform.
   */
  async list(options: {
    search?: string;
    type?: OrgType;
    status?: OrgStatus;
    page?: number;
    pageSize?: number;
  }): Promise<Paginated<OrganizationRow>> {
    const page = options.page ?? 1;
    const pageSize = options.pageSize ?? 25;
    const repo = this.ds.getRepository(Organization);

    const where: Record<string, unknown> = {};
    if (options.type) where.type = options.type;
    if (options.status) where.status = options.status;
    if (options.search?.trim()) {
      where.name = ILike(`%${escapeLike(options.search.trim())}%`);
    }

    const [organizations, total] = await repo.findAndCount({
      where,
      order: { createdAt: 'DESC' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    });

    if (organizations.length === 0) return paginate([], total, page, pageSize);

    const ids = organizations.map((o) => o.id);
    const countBy = async (entity: typeof User | typeof Student | typeof Course) => {
      const rows = await this.ds
        .getRepository(entity)
        .createQueryBuilder('e')
        .select('e.organization_id', 'orgId')
        .addSelect('COUNT(*)', 'count')
        .where('e.organization_id IN (:...ids)', { ids })
        .groupBy('e.organization_id')
        .getRawMany<{ orgId: string; count: string }>();
      return new Map(rows.map((r) => [r.orgId, toNumber(r.count)]));
    };

    const [users, students, courses] = await Promise.all([
      countBy(User),
      countBy(Student),
      countBy(Course),
    ]);

    return paginate(
      organizations.map((o) => ({
        ...o,
        userCount: users.get(o.id) ?? 0,
        studentCount: students.get(o.id) ?? 0,
        courseCount: courses.get(o.id) ?? 0,
      })) as OrganizationRow[],
      total,
      page,
      pageSize,
    );
  }

  async findOne(id: string): Promise<Organization> {
    const org = await this.ds.getRepository(Organization).findOne({ where: { id } });
    if (!org) throw new NotFoundException(msg('notFound.organization'));
    return org;
  }

  /**
   * Update an organization. Suspending one ends its people's sessions
   * immediately rather than whenever their access tokens happen to expire —
   * otherwise "suspended" means "suspended in up to fifteen minutes".
   */
  async update(
    id: string,
    dto: { name?: string; phone?: string | null; status?: OrgStatus },
  ): Promise<Organization> {
    const org = await this.findOne(id);
    await this.ds.getRepository(Organization).update(id, dto);

    if (dto.status === 'suspended' && org.status !== 'suspended') {
      const users = await this.ds.getRepository(User).find({ where: { organizationId: id } });
      for (const user of users) {
        await this.ds.getRepository(User).increment({ id: user.id }, 'tokenVersion', 1);
        await this.refreshTokens.revokeAllForActor('user', user.id);
      }
    }

    return this.findOne(id);
  }

  /** Platform-wide totals for the admin overview. */
  async platformStats() {
    const [orgRows, users, students, pendingRequests] = await Promise.all([
      this.ds
        .getRepository(Organization)
        .createQueryBuilder('o')
        .select('o.type', 'type')
        .addSelect('o.status', 'status')
        .addSelect('COUNT(*)', 'count')
        .groupBy('o.type')
        .addGroupBy('o.status')
        .getRawMany<{ type: string; status: string; count: string }>(),
      this.ds.getRepository(User).count(),
      this.ds.getRepository(Student).count(),
      this.ds.query(
        `SELECT COUNT(*)::int AS count FROM registration_requests WHERE status = 'pending'`,
      ) as Promise<{ count: number }[]>,
    ]);

    const byType = { course_center: 0, private_school: 0 };
    let active = 0;
    let suspended = 0;
    for (const row of orgRows) {
      const n = toNumber(row.count);
      if (row.type in byType) byType[row.type as keyof typeof byType] += n;
      if (row.status === 'active') active += n;
      else suspended += n;
    }

    return {
      organizations: { total: active + suspended, active, suspended, ...byType },
      users,
      students,
      pendingRegistrations: pendingRequests[0]?.count ?? 0,
    };
  }

  /**
   * Daily visit counts for the last `days` days.
   *
   * Aggregated in SQL. The old admin dashboard pulled 1000 raw rows into the
   * browser and grouped them there, which was both slow and silently wrong once
   * there were more than 1000 visits.
   */
  async visitAnalytics(days = 7) {
    const rows = await this.ds
      .getRepository(PageVisit)
      .createQueryBuilder('v')
      .select("to_char(date_trunc('day', v.created_at), 'YYYY-MM-DD')", 'day')
      .addSelect('COUNT(*)', 'visits')
      .addSelect('COUNT(DISTINCT v.visitor_hash)', 'uniqueVisitors')
      .where("v.created_at >= now() - (:days || ' days')::interval", { days })
      .groupBy('day')
      .orderBy('day', 'ASC')
      .getRawMany<{ day: string; visits: string; uniqueVisitors: string }>();

    return rows.map((r) => ({
      day: r.day,
      visits: toNumber(r.visits),
      uniqueVisitors: toNumber(r.uniqueVisitors),
    }));
  }
}
