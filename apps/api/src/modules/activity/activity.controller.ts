import { Permission } from '../../common/decorators/access.decorator';
import { Controller, Get, Query } from '@nestjs/common';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PaginationQueryDto, paginate } from '../../common/dto/pagination.dto';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { ActionLog } from '../../database/entities';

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
 */
@Controller('activity')
export class ActivityController {
  private readonly repo;

  constructor(repos: TenantRepositoryFactory) {
    this.repo = repos.forEntity(ActionLog);
  }

  @Get()
  @Permission('students.view', 'groups.view')
  async list(@Query() query: ActivityQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const where: Record<string, unknown> = {};
    if (query.entityType) where.entityType = query.entityType;
    if (query.entityId) where.entityId = query.entityId;

    const [items, total] = await this.repo.findAndCount({
      where,
      order: { createdAt: 'DESC' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    });
    return paginate(items, total, page, pageSize);
  }
}
