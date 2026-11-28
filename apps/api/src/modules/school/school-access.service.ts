import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { ActorType } from '@edu/contracts';
import { msg } from '../../common/i18n';
import { TenantContext } from '../../common/tenant/tenant-context';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import { AcademicYear, ClassSubjectAssignment, GradingPeriod, Teacher } from '../../database/entities';

/**
 * Who may do what inside the school features.
 *
 * The access guard already keeps teachers on teacher routes; this is the
 * second half — inside those routes, a teacher works only with the class ×
 * subject pairs assigned to them. Administrators and members are unrestricted.
 */
@Injectable()
export class SchoolAccessService {
  private readonly teachers: TenantRepository<Teacher>;
  private readonly assignments: TenantRepository<ClassSubjectAssignment>;
  private readonly years: TenantRepository<AcademicYear>;
  private readonly periods: TenantRepository<GradingPeriod>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly tenant: TenantContext,
  ) {
    this.teachers = repos.forEntity(Teacher);
    this.assignments = repos.forEntity(ClassSubjectAssignment);
    this.years = repos.forEntity(AcademicYear);
    this.periods = repos.forEntity(GradingPeriod);
  }

  get isTeacher(): boolean {
    return this.tenant.role === 'teacher';
  }

  actor(): { type: ActorType; id: string } {
    const actor = this.tenant.actor;
    if (!actor) throw new ForbiddenException(msg('generic.forbidden'));
    return actor;
  }

  /** The signed-in teacher's teacher record, or null for anyone else. */
  async currentTeacher(): Promise<Teacher | null> {
    if (!this.isTeacher) return null;
    const teacher = await this.teachers.findOne({ where: { userId: this.actor().id } });
    if (!teacher) throw new ForbiddenException(msg('school.noTeacherProfile'));
    return teacher;
  }

  /** A teacher may only work with a class × subject that names them. */
  async assertCanTeach(classId: string, subjectId: string): Promise<void> {
    const teacher = await this.currentTeacher();
    if (!teacher) return;
    const assigned = await this.assignments.exists({ classId, subjectId, teacherId: teacher.id });
    if (!assigned) throw new ForbiddenException(msg('school.notYourClass'));
  }

  /** The subjects a teacher account teaches in a class; null for anyone unrestricted. */
  async subjectsTaught(classId: string): Promise<Set<string> | null> {
    if (!this.isTeacher) return null;
    const teacher = await this.teachers.findOne({ where: { userId: this.actor().id } });
    if (!teacher) return new Set();
    const rows = await this.assignments.find({ where: { classId, teacherId: teacher.id } });
    return new Set(rows.map((row) => row.subjectId));
  }

  async requireYear(id: string): Promise<AcademicYear> {
    const year = await this.years.findOneById(id);
    if (!year) throw new NotFoundException(msg('notFound.academicYear'));
    return year;
  }

  /** A closed academic year is read-only for everyone. */
  async assertYearOpen(yearOrId: string | AcademicYear): Promise<AcademicYear> {
    const year = typeof yearOrId === 'string' ? await this.requireYear(yearOrId) : yearOrId;
    if (year.status === 'closed') throw new ForbiddenException(msg('school.yearClosed'));
    return year;
  }

  async requirePeriod(id: string): Promise<GradingPeriod> {
    const period = await this.periods.findOneById(id);
    if (!period) throw new NotFoundException(msg('notFound.gradingPeriod'));
    return period;
  }

  /** A locked period's grades cannot change until an administrator unlocks it. */
  assertPeriodOpen(period: GradingPeriod): void {
    if (period.locked) throw new ForbiddenException(msg('school.periodLocked'));
  }
}
