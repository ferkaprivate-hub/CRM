import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { can, type Grants } from '@edu/contracts';
import { msg } from '../../common/i18n';
import { TenantContext } from '../../common/tenant/tenant-context';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import { Teacher } from '../../database/entities';

/**
 * Who may reach which teacher's salary.
 *
 * Salaries are a course centre's. A teacher account (`users.role = 'teacher'`)
 * holds no salary permission by default; if a director's role gives it one,
 * it sees its own row only — every other teacher answers *not found*, as
 * `GroupAccessService` does for groups — and may change nothing.
 */
@Injectable()
export class SalaryAccessService {
  private readonly teachers: TenantRepository<Teacher>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly tenant: TenantContext,
  ) {
    this.teachers = repos.forEntity(Teacher);
  }

  /** The guard checks this on the salary routes; the teacher form's tariff field checks it here. */
  assertCentre(): void {
    if (this.tenant.orgType !== 'course_center') throw new ForbiddenException(msg('school.onlyCentres'));
  }

  /** Giving a tariff from the teacher form needs the same permission as the salary routes. */
  assertCanSetTariff(grants: Grants): void {
    this.assertCentre();
    if (!can(grants, 'salaries.tariffs')) throw new ForbiddenException(msg('generic.forbidden'));
    this.assertCanWrite();
  }

  /** A teacher account is told nothing of KPI and penalties, its own included (the owner's decision of 2026-12-12). */
  isTeacherAccount(): boolean {
    return this.tenant.role === 'teacher';
  }

  /** A teacher account may at most read its own row. */
  assertCanWrite(): void {
    if (this.isTeacherAccount()) throw new ForbiddenException(msg('generic.forbidden'));
  }

  /**
   * The one teacher a teacher account is limited to (null when it has no
   * teacher record, so it sees nothing); undefined for every other account.
   */
  async ownTeacherId(): Promise<string | null | undefined> {
    if (!this.isTeacherAccount()) return undefined;
    const actor = this.tenant.actor;
    if (!actor || actor.type !== 'user') return null;
    const own = await this.teachers.findOne({ where: { userId: actor.id }, select: { id: true } });
    return own?.id ?? null;
  }

  /** A teacher the caller may read the salary of. */
  async requireTeacher(id: string): Promise<Teacher> {
    const own = await this.ownTeacherId();
    const teacher = own === undefined || own === id ? await this.teachers.findOneById(id) : null;
    if (!teacher) throw new NotFoundException(msg('notFound.teacher'));
    return teacher;
  }
}
