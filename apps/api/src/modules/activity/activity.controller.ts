import { Permission } from '../../common/decorators/access.decorator';
import { Controller, Get, Query } from '@nestjs/common';
import { Brackets } from 'typeorm';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { can } from '@edu/contracts';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PaginationQueryDto, paginate } from '../../common/dto/pagination.dto';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { ActionLog } from '../../database/entities';
import type { AuthenticatedPrincipal } from '../auth/jwt.types';
import { seesMoney } from '../payment-stops/sees-money';

/**
 * Entries about what teachers are paid: payouts, tariffs, KPI and penalties,
 * and putting a teacher on a tariff (`teacher` · `set_salary`).
 */
const SALARY_ENTITIES = ['salary_payout', 'salary_tariff', 'salary_adjustment'];
const SALARY_ACTION = 'set_salary';

/**
 * A student moved to another group (work item #23): one entry, on the student,
 * shown on both groups' pages too. Its `amount` is the money that moved.
 */
const MOVE = { entityType: 'student', action: 'move_group' } as const;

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
 * their KPI and penalties (the owner's decision of 2026-12-12). A move's sum
 * goes only to someone who may see money (`seesMoney`).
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
    if (query.entityType === 'course' && query.entityId) {
      // A group's page also lists the students moved out of it and into it.
      const courseId = query.entityId;
      entries.andWhere(
        new Brackets((either) =>
          either
            .where('a.entity_type = :entityType AND a.entity_id = :entityId', { entityType: 'course', entityId: courseId })
            .orWhere(
              new Brackets((moved) =>
                moved
                  .where('a.entity_type = :moveEntity AND a.action = :moveAction', {
                    moveEntity: MOVE.entityType,
                    moveAction: MOVE.action,
                  })
                  .andWhere(
                    // Its own parameter, as text: `:entityId` is typed uuid by the comparison above.
                    new Brackets((group) =>
                      group
                        .where(`a.metadata->>'fromCourseId' = CAST(:movedCourse AS text)`, { movedCourse: courseId })
                        .orWhere(`a.metadata->>'toCourseId' = CAST(:movedCourse AS text)`),
                    ),
                  ),
              ),
            ),
        ),
      );
    } else {
      if (query.entityType) entries.andWhere('a.entity_type = :entityType', { entityType: query.entityType });
      if (query.entityId) entries.andWhere('a.entity_id = :entityId', { entityId: query.entityId });
    }
    if (!seesSalaries) {
      entries
        .andWhere('a.entity_type NOT IN (:...salaryEntities)', { salaryEntities: SALARY_ENTITIES })
        .andWhere('a.action <> :salaryAction', { salaryAction: SALARY_ACTION });
    }
    const [items, total] = await entries
      .orderBy('a.createdAt', 'DESC')
      // Entries of one request share their moment; the id keeps pages from repeating or skipping one.
      .addOrderBy('a.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    if (!seesMoney(principal)) {
      for (const item of items) {
        if (item.entityType === MOVE.entityType && item.action === MOVE.action && item.metadata) {
          const { amount: _amount, ...rest } = item.metadata;
          item.metadata = rest;
        }
      }
    }
    return paginate(items, total, page, pageSize);
  }
}
