import { Permission } from '../../common/decorators/access.decorator';
import { Controller, Get, Query } from '@nestjs/common';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { can } from '@edu/contracts';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PaginationQueryDto, paginate } from '../../common/dto/pagination.dto';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { ActionLog } from '../../database/entities';
import type { AuthenticatedPrincipal } from '../auth/jwt.types';

/**
 * Entries about what teachers are paid: payouts, tariffs, KPI and penalties,
 * and putting a teacher on a tariff (`teacher` · `set_salary`).
 */
const SALARY_ENTITIES = ['salary_payout', 'salary_tariff', 'salary_adjustment'];
const SALARY_ACTION = 'set_salary';

class ActivityQueryDto extends PaginationQueryDto {
  @IsOptional() @IsString() @MaxLength(50)
  entityType?: string;

  @IsOptional() @IsUUID()
  entityId?: string;

  @IsOptional() @IsIn(['asc', 'desc'])
  declare sortDir?: 'asc' | 'desc';
}

/**
 * The audit trail, scoped to the caller's organization.
 *
 * These are the rows behind the student and group "Activity" tabs. They were
 * permanently empty before the rewrite: nothing at the old client-side
 * `logAction` call sites passed `organization_id`, so every row landed with a
 * null org and this filter matched none of them.
 *
 * The whole trail is open to anyone who can see students or groups, and it
 * names sums, so entries about pay are left out for an account that cannot open
 * Salaries, and always for a teacher account: a teacher is told nothing of
 * their KPI and penalties (the owner's decision of 2026-12-12).
 */
@Controller('activity')
export class ActivityController {
  private readonly repo;

  constructor(repos: TenantRepositoryFactory) {
    this.repo = repos.forEntity(ActionLog);
  }

  @Get()
  @Permission('students.view', 'groups.view')
  async list(@Query() query: ActivityQueryDto, @CurrentUser() principal: AuthenticatedPrincipal) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const seesSalaries = principal.role !== 'teacher' && can(principal.grants, 'salaries.view');

    const entries = this.repo.createQueryBuilder('a');
    if (query.entityType) entries.andWhere('a.entity_type = :entityType', { entityType: query.entityType });
    if (query.entityId) entries.andWhere('a.entity_id = :entityId', { entityId: query.entityId });
    if (!seesSalaries) {
      entries
        .andWhere('a.entity_type NOT IN (:...salaryEntities)', { salaryEntities: SALARY_ENTITIES })
        .andWhere('a.action <> :salaryAction', { salaryAction: SALARY_ACTION });
    }
    const [items, total] = await entries
      .orderBy('a.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return paginate(items, total, page, pageSize);
  }
}
