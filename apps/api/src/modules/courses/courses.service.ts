import { Injectable } from '@nestjs/common';
import type { FindManyOptions } from 'typeorm';
import { CrudService } from '../../common/services/crud.service';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Course } from '../../database/entities';

/** "Courses" in the database; the UI calls them Groups. */
@Injectable()
export class CoursesService extends CrudService<Course> {
  constructor(repos: TenantRepositoryFactory) {
    super(repos, Course, 'notFound.group', ['name', 'subject', 'level'], ['name', 'monthlyFee', 'createdAt'], {
      column: 'name',
      dir: 'ASC',
    });
  }

  protected override listRelations(): FindManyOptions<Course>['relations'] {
    // The teacher's name is derived from this relation rather than stored on
    // the course; the old denormalized `teacher_name` column went stale every
    // time a teacher was renamed.
    return { teacher: true, office: true };
  }
}
