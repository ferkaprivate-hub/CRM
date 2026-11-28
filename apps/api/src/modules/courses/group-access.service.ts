import { Injectable, NotFoundException } from '@nestjs/common';
import { In, IsNull, MoreThanOrEqual } from 'typeorm';
import { can } from '@edu/contracts';
import { msg } from '../../common/i18n';
import { ClockService } from '../../common/services/clock.service';
import { TenantContext } from '../../common/tenant/tenant-context';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import { Course, CourseLesson, CourseSchedule, Teacher } from '../../database/entities';
import type { AuthenticatedPrincipal } from '../auth/jwt.types';

/**
 * Which groups a person may reach, at a course centre.
 *
 * A teacher account works only with the groups it teaches, whatever menus its
 * role opens, and someone else's group answers *not found* rather than
 * *forbidden*: it does not exist as far as they are concerned. A group is a
 * teacher's if it names them, a schedule in it names them, or a single lesson
 * was given to them.
 */
@Injectable()
export class GroupAccessService {
  private readonly courses: TenantRepository<Course>;
  private readonly teachers: TenantRepository<Teacher>;
  private readonly schedules: TenantRepository<CourseSchedule>;
  private readonly lessons: TenantRepository<CourseLesson>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly tenant: TenantContext,
    private readonly clock: ClockService,
  ) {
    this.courses = repos.forEntity(Course);
    this.teachers = repos.forEntity(Teacher);
    this.schedules = repos.forEntity(CourseSchedule);
    this.lessons = repos.forEntity(CourseLesson);
  }

  /** The signed-in account's teacher record, or null if it has none. */
  async currentTeacher(): Promise<Teacher | null> {
    const actor = this.tenant.actor;
    if (!actor || actor.type !== 'user') return null;
    return this.teachers.findOne({ where: { userId: actor.id } });
  }

  async groupsOf(teacherId: string): Promise<string[]> {
    const [named, scheduled, given] = await Promise.all([
      this.courses.find({ where: { teacherId }, select: { id: true } }),
      this.schedules.find({ where: { teacherId }, select: { id: true, courseId: true } }),
      this.lessons.find({ where: { teacherId }, select: { id: true, courseId: true } }),
    ]);
    return [...new Set([...named.map((c) => c.id), ...scheduled.map((s) => s.courseId), ...given.map((l) => l.courseId)])];
  }

  /**
   * The groups a centre's teacher account is limited to; null for every other
   * account. At a private school a teacher's limits are their classes and subjects
   * (`SchoolAccessService`), and groups follow the role like any other menu.
   */
  async ownGroupIds(): Promise<string[] | null> {
    if (this.tenant.role !== 'teacher' || this.tenant.orgType === 'private_school') return null;
    const teacher = await this.currentTeacher();
    return teacher ? this.groupsOf(teacher.id) : [];
  }

  /**
   * A group the caller may read.
   *
   * Someone who reached this through "My lessons" alone, without the Groups
   * menu, and who is not a teacher, teaches nothing: there is no group to give
   * them.
   */
  async requireReadable(courseId: string, who: AuthenticatedPrincipal): Promise<Course> {
    const own = await this.ownGroupIds();
    const allowed = own ? own.includes(courseId) : can(who.grants, 'groups.view', 'groups.schedules', 'groups.attendance');
    const course = allowed ? await this.courses.findOneById(courseId) : null;
    if (!course) throw new NotFoundException(msg('notFound.group'));
    return course;
  }

  /**
   * The groups out of `ids` that have not ended, for a list that needs their
   * names. One that has not started yet is kept: its teacher is preparing it.
   */
  findActive(ids: string[]): Promise<Course[]> {
    if (!ids.length) return Promise.resolve([]);
    const today = this.clock.today();
    return this.courses.find({
      where: [
        { id: In(ids), endDate: IsNull() },
        { id: In(ids), endDate: MoreThanOrEqual(today) },
      ],
      order: { name: 'ASC' },
    });
  }
}
