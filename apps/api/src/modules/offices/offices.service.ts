import { Injectable } from '@nestjs/common';
import { CrudService } from '../../common/services/crud.service';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Office } from '../../database/entities';

@Injectable()
export class OfficesService extends CrudService<Office> {
  constructor(repos: TenantRepositoryFactory) {
    super(repos, Office, 'notFound.office', ['name', 'address', 'phone'], ['name', 'createdAt'], {
      column: 'name',
      dir: 'ASC',
    });
  }
}
