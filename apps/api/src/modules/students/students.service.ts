import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { parseContactPhone } from '@edu/core';
import { MoreThan, Raw, type DeepPartial, type FindManyOptions, type FindOptionsWhere } from 'typeorm';
import { msg } from '../../common/i18n';
import { CrudService } from '../../common/services/crud.service';
import { fullNameContains } from '../../common/services/list-search';
import type { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Payment, Student } from '../../database/entities';
import type { StudentListQueryDto } from './dto/student-query.dto';
import { TenantContext } from '../../common/tenant/tenant-context';

@Injectable()
export class StudentsService extends CrudService<Student> {
  private readonly payments;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly tenant: TenantContext,
  ) {
    super(
      repos,
      Student,
      'notFound.student',
      ['phone', 'guardianPhone', 'email'],
      ['firstName', 'lastName', 'status', 'createdAt'],
      { column: 'firstName', dir: 'ASC' },
    );
    this.payments = repos.forEntity(Payment);
  }

  protected override buildWhere(query: PaginationQueryDto): FindOptionsWhere<Student> {
    const q = query as StudentListQueryDto;
    const where: FindOptionsWhere<Student> = {};
    if (q.status) where.status = q.status;
    if (q.officeId) where.officeId = q.officeId;
    // Who can be added to a group: everyone who is not in it now. A student of
    // this organization can only have enrolments of this organization (the
    // composite foreign key), so the group's id is enough.
    if (q.notInCourseId) {
      where.id = Raw(
        (id) =>
          `NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.student_id = ${id} AND e.course_id = :notInCourseId AND e.status = 'active')`,
        { notInCourseId: q.notInCourseId },
      );
    }
    return where;
  }

  /** Two students with one first name are in the order of their last names. */
  protected override readonly thenBy = { lastName: 'ASC' } as const;

  protected override searchWhere(pattern: string): FindOptionsWhere<Student>[] {
    return [{ firstName: fullNameContains(pattern) }, ...super.searchWhere(pattern)];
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
  /**
   * A student's and guardian's numbers: `+` and the country code, valid for
   * that country, stored as E.164 (the owner's decision of 2026-11-26). A
   * number left as it was saved before the rule is kept until someone changes
   * it, so an old record can still be edited.
   */
  private contactPhones<T extends { phone?: string | null; guardianPhone?: string | null }>(data: T, existing?: Student): T {
    const out = { ...data };
    for (const field of ['phone', 'guardianPhone'] as const) {
      const raw = data[field];
      if (raw === undefined) continue;
      const typed = raw?.trim() ?? '';
      if (!typed) {
        out[field] = null;
        continue;
      }
      if (existing && typed === existing[field]) continue;
      const parsed = parseContactPhone(typed);
      if (!parsed) throw new BadRequestException(msg(field === 'phone' ? 'validation.contactPhone' : 'validation.guardianPhone'));
      out[field] = parsed;
    }
    return out;
  }

  override async update(id: string, data: DeepPartial<Student>): Promise<Student> {
    const existing = await this.findOne(id);
    return super.update(id, this.contactPhones(data as Partial<Student>, existing) as DeepPartial<Student>);
  }

  override async create(input: DeepPartial<Student>): Promise<Student> {
    const data = this.contactPhones(input as Partial<Student>) as DeepPartial<Student>;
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

  /**
   * A student who has paid anything can't be deleted (the owner's decision of
   * 2026-11-26): deleting erased their payments and the money with them.
   * Withdrawing them from their groups is how they leave.
   */
  override async remove(id: string): Promise<Student> {
    await this.findOne(id);
    if (await this.payments.exists({ studentId: id, amountPaid: MoreThan(0) })) {
      throw new ConflictException(msg('student.hasPayments'));
    }
    return super.remove(id);
  }
}
