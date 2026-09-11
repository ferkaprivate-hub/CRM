import { Injectable } from '@nestjs/common';
import { CrudService } from '../../common/services/crud.service';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Teacher } from '../../database/entities';

@Injectable()
export class TeachersService extends CrudService<Teacher> {
  constructor(repos: TenantRepositoryFactory) {
    super(
      repos,
      Teacher,
      'notFound.teacher',
      ['firstName', 'lastName', 'phone', 'email'],
      ['firstName', 'lastName', 'status', 'createdAt'],
      { column: 'firstName', dir: 'ASC' },
    );
  }
}
