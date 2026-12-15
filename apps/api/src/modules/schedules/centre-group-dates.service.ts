import { Injectable } from '@nestjs/common';
import type { DateOnly } from '@edu/contracts';
import { ClockService } from '../../common/services/clock.service';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import { Course, CourseSchedule } from '../../database/entities';
import { PaymentTimelineService } from '../finance/payment-timeline.service';
import { PaymentStopsService } from '../payment-stops/payment-stops.service';

/**
 * A course centre's group ends when its last schedule ends.
 *
 * The end date is not typed on the group form (the owner's decision): it is
 * the latest end among the group's schedules, and there is none while any
 * schedule runs on with no end, or while the group has no schedule at all. It
 * is stored rather than worked out on each read because billing reads
 * `courses.end_date` in many places, and every one of them would otherwise have
 * to know about schedules: once the group ends, its students stop being billed.
 *
 * Asked after every change to a group's schedules. When the end moves in a
 * group billed by lessons, its recorded months are worked out again from this
 * month on, as when its fee or lesson days change. Whether or not it moves,
 * other lesson days move a new student's first due date (after their third
 * lesson), so whoever was stopped for it and is no longer late is let back.
 */
@Injectable()
export class CentreGroupDatesService {
  private readonly courses: TenantRepository<Course>;
  private readonly schedules: TenantRepository<CourseSchedule>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly clock: ClockService,
    private readonly timelines: PaymentTimelineService,
    private readonly stops: PaymentStopsService,
  ) {
    this.courses = repos.forEntity(Course);
    this.schedules = repos.forEntity(CourseSchedule);
  }

  /** The last day of the last schedule; null while one has no end, or there is none. */
  static endOf(schedules: { endDate: DateOnly | null }[]): DateOnly | null {
    let last: DateOnly | null = null;
    for (const schedule of schedules) {
      if (schedule.endDate === null) return null;
      if (last === null || schedule.endDate > last) last = schedule.endDate;
    }
    return last;
  }

  async sync(courseId: string): Promise<void> {
    const course = await this.courses.findOneById(courseId);
    if (!course) return;
    const schedules = await this.schedules.find({ where: { courseId }, select: { id: true, endDate: true } });
    const end = CentreGroupDatesService.endOf(schedules);
    if (end !== course.endDate) {
      await this.courses.update(courseId, { endDate: end });
      if (await this.timelines.isDaily(course)) {
        await this.timelines.recalculate({ courseId }, { fromMonth: this.clock.currentMonthKey() });
      }
    }
    await this.stops.refresh({ courseId });
  }
}
