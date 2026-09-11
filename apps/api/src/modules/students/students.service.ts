import { Injectable } from '@nestjs/common';
import type { FindManyOptions, FindOptionsWhere } from 'typeorm';
import { CrudService } from '../../common/services/crud.service';
import type { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Student } from '../../database/entities';
import type { StudentListQueryDto } from './dto/student-query.dto';

@Injectable()
export class StudentsService extends CrudService<Student> {
  constructor(repos: TenantRepositoryFactory) {
    super(
      repos,
      Student,
      'notFound.student',
      ['firstName', 'lastName', 'phone', 'guardianPhone', 'email'],
      ['firstName', 'lastName', 'status', 'createdAt'],
      { column: 'firstName', dir: 'ASC' },
    );
  }

  protected override buildWhere(query: PaginationQueryDto): FindOptionsWhere<Student> {
    const q = query as StudentListQueryDto;
    const where: FindOptionsWhere<Student> = {};
    if (q.status) where.status = q.status;
    if (q.officeId) where.officeId = q.officeId;
    return where;
  }

  protected override listRelations(): FindManyOptions<Student>['relations'] {
    return { office: true };
  }
}
