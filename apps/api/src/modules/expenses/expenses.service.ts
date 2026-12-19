import { Injectable, NotFoundException } from '@nestjs/common';
import { Between, IsNull, type DeepPartial, type FindManyOptions, type FindOptionsWhere } from 'typeorm';
import { type ExpenseCategory, type ExpenseSummaryDto, NO_OFFICE } from '@edu/contracts';
import { firstDayOfMonth, lastDayOfMonth } from '@edu/core';
import { msg } from '../../common/i18n';
import type { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { CrudService } from '../../common/services/crud.service';
import { containsSql, searchPattern } from '../../common/services/list-search';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { toNumber } from '../../database/transformers';
import { Expense, Office } from '../../database/entities';
import type { ExpenseListQueryDto, ExpenseSummaryQueryDto } from './dto/expense-query.dto';

@Injectable()
export class ExpensesService extends CrudService<Expense> {
  private readonly offices;

  constructor(repos: TenantRepositoryFactory) {
    super(repos, Expense, 'notFound.expense', ['description', 'vendor'], ['expenseDate', 'amount', 'category'], {
      column: 'expenseDate',
      dir: 'DESC',
    });
    this.offices = repos.forEntity(Office);
  }

  /** The last one added comes first within a day. */
  protected override readonly thenBy = { createdAt: 'DESC' } as const;

  protected override listRelations(): FindManyOptions<Expense>['relations'] {
    return { office: true };
  }

  protected override buildWhere(query: PaginationQueryDto): FindOptionsWhere<Expense> {
    const q = query as ExpenseListQueryDto;
    const where: FindOptionsWhere<Expense> = {};
    if (q.month) where.expenseDate = Between(firstDayOfMonth(q.month), lastDayOfMonth(q.month));
    if (q.officeId) where.officeId = q.officeId === NO_OFFICE ? IsNull() : q.officeId;
    if (q.category) where.category = q.category;
    return where;
  }

  /** Added up in the database: the list comes a page at a time. */
  async summary(filter: ExpenseSummaryQueryDto): Promise<ExpenseSummaryDto> {
    const query = this.repo
      .createQueryBuilder('e')
      .select('e.category', 'category')
      .addSelect('COUNT(*)', 'count')
      .addSelect('COALESCE(SUM(e.amount), 0)', 'total')
      .groupBy('e.category')
      .orderBy('e.category');
    if (filter.month) {
      query.andWhere('e.expense_date BETWEEN :from AND :to', {
        from: firstDayOfMonth(filter.month),
        to: lastDayOfMonth(filter.month),
      });
    }
    if (filter.officeId === NO_OFFICE) query.andWhere('e.office_id IS NULL');
    else if (filter.officeId) query.andWhere('e.office_id = :officeId', { officeId: filter.officeId });
    const pattern = searchPattern(filter.search);
    if (pattern) {
      query.andWhere(`(${this.searchableColumns.map((column) => containsSql(`e.${column}`, 'pattern')).join(' OR ')})`, { pattern });
    }
    const rows = await query.getRawMany<{ category: ExpenseCategory; count: string; total: string }>();
    const byCategory = rows.map((r) => ({ category: r.category, total: toNumber(r.total), count: toNumber(r.count) }));
    return {
      total: byCategory.reduce((sum, c) => sum + c.total, 0),
      count: byCategory.reduce((sum, c) => sum + c.count, 0),
      byCategory,
    };
  }

  override async create(data: DeepPartial<Expense>): Promise<Expense> {
    await this.assertOffice(data.officeId);
    return super.create(data);
  }

  override async update(id: string, data: DeepPartial<Expense>): Promise<Expense> {
    await this.assertOffice(data.officeId);
    return super.update(id, data);
  }

  /** Read through the tenant repository, so another organization's branch is simply not found. */
  private async assertOffice(officeId: string | null | undefined): Promise<void> {
    if (officeId && !(await this.offices.findOneById(officeId))) throw new NotFoundException(msg('notFound.office'));
  }
}
