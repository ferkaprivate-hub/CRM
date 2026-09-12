import { Injectable } from '@nestjs/common';
import type { DeepPartial, FindManyOptions, FindOptionsWhere } from 'typeorm';
import { CrudService } from '../../common/services/crud.service';
import type { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Student } from '../../database/entities';
import type { StudentListQueryDto } from './dto/student-query.dto';
import { TenantContext } from '../../common/tenant/tenant-context';

@Injectable()
export class StudentsService extends CrudService<Student> {
  constructor(
    repos: TenantRepositoryFactory,
    private readonly tenant: TenantContext,
  ) {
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

  /**
   * Assigns the next per-organization student number (ST-000123).
   *
   * The transaction-scoped advisory lock serializes concurrent creates within
   * one organization, so two admins adding students at the same moment cannot
   * read the same MAX and collide on the unique number.
   */
  override async create(data: DeepPartial<Student>): Promise<Student> {
    const manager = this.tenant.manager;
    const orgId = this.tenant.requireOrganizationId();
    if (manager) {
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`student_number:${orgId}`]);
    }
    const row = await this.repo
      .createQueryBuilder('s')
      .select('COALESCE(MAX(s.student_number), 0)', 'max')
      .getRawOne<{ max: string | number }>();
    const studentNumber = Number(row?.max ?? 0) + 1;
    return super.create({ ...data, studentNumber } as DeepPartial<Student>);
  }
}
