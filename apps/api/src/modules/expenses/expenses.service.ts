import { Injectable } from '@nestjs/common';
import { CrudService } from '../../common/services/crud.service';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Expense } from '../../database/entities';

@Injectable()
export class ExpensesService extends CrudService<Expense> {
  constructor(repos: TenantRepositoryFactory) {
    super(repos, Expense, 'notFound.expense', ['description', 'vendor'], ['expenseDate', 'amount', 'category'], {
      column: 'expenseDate',
      dir: 'DESC',
    });
  }
}
