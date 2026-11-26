import { ConflictException, Injectable } from '@nestjs/common';
import { In, IsNull, MoreThanOrEqual, type FindManyOptions } from 'typeorm';
import { CrudService } from '../../common/services/crud.service';
import { ClockService } from '../../common/services/clock.service';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { AcademicYear, CourseSchedule, Lesson, Teacher } from '../../database/entities';
import { msg } from '../../common/i18n';

@Injectable()
export class TeachersService extends CrudService<Teacher> {
  private readonly schedules;
  private readonly lessons;
  private readonly years;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly clock: ClockService,
  ) {
    super(
      repos,
      Teacher,
      'notFound.teacher',
      ['firstName', 'lastName', 'phone', 'email'],
      ['firstName', 'lastName', 'status', 'createdAt'],
      { column: 'firstName', dir: 'ASC' },
    );
    this.schedules = repos.forEntity(CourseSchedule);
    this.lessons = repos.forEntity(Lesson);
    this.years = repos.forEntity(AcademicYear);
  }

  /** The sign-in account comes along so the list can show login status. */
  protected override listRelations(): FindManyOptions<Teacher>['relations'] {
    return { user: true };
  }

  /**
   * A teacher still teaching can't be deleted (the owner's decision of
   * 2026-11-26): deleting one left their running lessons with no teacher.
   * At a centre that is a schedule that has not ended; at a school a
   * timetable lesson in a year that has not ended. Give those lessons another
   * teacher (or let them end) first.
   */
  override async remove(id: string): Promise<Teacher> {
    await this.findOne(id);
    const today = this.clock.today();
    const teaching =
      (await this.schedules.exists({ teacherId: id, endDate: IsNull() })) ||
      (await this.schedules.exists({ teacherId: id, endDate: MoreThanOrEqual(today) }));
    let timetable = false;
    if (!teaching) {
      const current = await this.years.find({ where: { endDate: MoreThanOrEqual(today) } });
      timetable = current.length > 0 && (await this.lessons.exists({ teacherId: id, academicYearId: In(current.map((y) => y.id)) }));
    }
    if (teaching || timetable) throw new ConflictException(msg('teacher.stillTeaching'));
    return super.remove(id);
  }
}
