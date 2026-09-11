import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { FindManyOptions, FindOptionsWhere } from 'typeorm';
import { CrudService } from '../../common/services/crud.service';
import type { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Course, Enrollment, Student } from '../../database/entities';
import type { CreateEnrollmentDto } from './dto/enrollment.dto';
import type { EnrollmentListQueryDto } from './dto/enrollment-query.dto';
import { msg } from '../../common/i18n';

@Injectable()
export class EnrollmentsService extends CrudService<Enrollment> {
  private readonly students;
  private readonly courses;

  constructor(repos: TenantRepositoryFactory) {
    super(repos, Enrollment, 'notFound.enrollment', [], ['enrollmentDate', 'createdAt'], {
      column: 'enrollmentDate',
      dir: 'DESC',
    });
    this.students = repos.forEntity(Student);
    this.courses = repos.forEntity(Course);
  }

  protected override buildWhere(query: PaginationQueryDto): FindOptionsWhere<Enrollment> {
    const q = query as EnrollmentListQueryDto;
    const where: FindOptionsWhere<Enrollment> = {};
    if (q.studentId) where.studentId = q.studentId;
    if (q.courseId) where.courseId = q.courseId;
    if (q.status) where.status = q.status;
    return where;
  }

  protected override listRelations(): FindManyOptions<Enrollment>['relations'] {
    return { student: true, course: true };
  }

  override async create(dto: CreateEnrollmentDto): Promise<Enrollment> {
    // Both parents are read through the tenant repository, so a reference to
    // another organization's row simply is not found. The composite foreign key
    // would refuse it anyway; this exists to return a clear 404 rather than a
    // constraint error.
    const student = await this.students.findOneById(dto.studentId);
    if (!student) throw new NotFoundException(msg('notFound.student'));

    const course = await this.courses.findOneById(dto.courseId);
    if (!course) throw new NotFoundException(msg('notFound.group'));

    const existing = await this.repo.findOne({
      where: { studentId: dto.studentId, courseId: dto.courseId, status: 'active' },
    });
    if (existing) {
      throw new ConflictException(msg('enrollment.duplicate'));
    }

    return super.create({
      ...dto,
      individualMonthlyFee: dto.individualMonthlyFee ?? null,
    });
  }
}
