import { Injectable } from '@nestjs/common';
import { IsNull, Not } from 'typeorm';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import { Course, SchoolClass } from '../../database/entities';

/**
 * A private school's group ends with the school year of its classes.
 *
 * The end date is not typed on the group form at a school (the owner's
 * decision): it is the last day of the latest year among the classes connected
 * to the group in the timetable screen, so connecting next year's 7-A carries
 * the group into next year. It is stored rather than worked out on each read
 * because billing reads `courses.end_date` in many places, and every one of them
 * would otherwise have to know about classes.
 *
 * A group with no class connected keeps the end date it has. Clearing it would
 * make a group that ended in May open-ended, and bill its students for every
 * month since.
 */
@Injectable()
export class SchoolGroupDatesService {
  private readonly classes: TenantRepository<SchoolClass>;
  private readonly courses: TenantRepository<Course>;

  constructor(repos: TenantRepositoryFactory) {
    this.classes = repos.forEntity(SchoolClass);
    this.courses = repos.forEntity(Course);
  }

  /** After a year's dates change: every group with a class in it. */
  async syncYear(academicYearId: string): Promise<void> {
    const linked = await this.classes.find({ where: { academicYearId, courseId: Not(IsNull()) } });
    await this.sync(linked.map((c) => c.courseId));
  }

  /** After a class joins or leaves a group, or is deleted. */
  async sync(courseIds: (string | null | undefined)[]): Promise<void> {
    const ids = [...new Set(courseIds.filter((id): id is string => Boolean(id)))];
    for (const courseId of ids) {
      const classes = await this.classes.find({ where: { courseId }, relations: { academicYear: true } });
      const ends = classes.map((c) => c.academicYear.endDate).sort();
      const last = ends[ends.length - 1];
      if (last) await this.courses.update(courseId, { endDate: last });
    }
  }
}
