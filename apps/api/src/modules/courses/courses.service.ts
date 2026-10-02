import { BadRequestException, Injectable } from '@nestjs/common';
import type { FindManyOptions } from 'typeorm';
import { CrudService } from '../../common/services/crud.service';
import { TenantRepository, TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Course, CourseSession, Room } from '../../database/entities';
import { msg } from '../../common/i18n';
import type { CourseSessionInputDto, CreateCourseDto, UpdateCourseDto } from './dto/course.dto';

/** "Courses" in the database; the UI calls them Groups. */
@Injectable()
export class CoursesService extends CrudService<Course> {
  private readonly sessions: TenantRepository<CourseSession>;
  private readonly rooms: TenantRepository<Room>;

  constructor(repos: TenantRepositoryFactory) {
    super(repos, Course, 'notFound.group', ['name', 'subject', 'level'], ['name', 'monthlyFee', 'createdAt'], {
      column: 'name',
      dir: 'ASC',
    });
    this.sessions = repos.forEntity(CourseSession);
    this.rooms = repos.forEntity(Room);
  }

  protected override listRelations(): FindManyOptions<Course>['relations'] {
    // The teacher's name is derived from this relation rather than stored on
    // the course; the old denormalized `teacher_name` column went stale every
    // time a teacher was renamed. Sessions and their rooms come too: the list
    // shows the weekly schedule, and a card has to know whether the room it
    // names has a camera on it.
    return { teacher: true, office: true, sessions: { room: true } };
  }

  /**
   * Create a group together with its weekly schedule.
   *
   * Named rather than overriding `create`: the inherited one takes a
   * `DeepPartial<Course>`, and narrowing a parameter in an override is the
   * kind of thing that typechecks nowhere and surprises everywhere. The
   * controller asks for this by name.
   */
  async createWithSessions(dto: CreateCourseDto): Promise<Course> {
    const { sessions, ...rest } = dto;
    const course = await this.create(rest);
    if (sessions) await this.replaceSessions(course.id, sessions);
    return this.findOne(course.id);
  }

  async updateWithSessions(id: string, dto: UpdateCourseDto): Promise<Course> {
    const { sessions, ...rest } = dto;
    await this.update(id, rest);
    // Absent means "leave the schedule alone"; an empty array means "clear
    // it". `??` would conflate the two and silently wipe a timetable on any
    // edit that did not happen to include one.
    if (sessions !== undefined) await this.replaceSessions(id, sessions);
    return this.findOne(id);
  }

  /**
   * Swap the group's whole weekly schedule.
   *
   * Replacing rather than diffing: the editor hands over the list it has on
   * screen, and a session carries nothing that outlives it — no attendance, no
   * marks — so there is nothing a stable row id would protect.
   */
  private async replaceSessions(courseId: string, input: CourseSessionInputDto[]): Promise<void> {
    this.assertNoOverlap(input);
    await this.assertRoomsInOffice(courseId, input);
    const existing = await this.sessions.find({ where: { courseId } });
    for (const row of existing) await this.sessions.delete(row.id);

    if (input.length === 0) return;
    await this.sessions.save(
      input.map((s) =>
        this.sessions.create({
          courseId,
          dayOfWeek: s.dayOfWeek as CourseSession['dayOfWeek'],
          startTime: s.startTime,
          endTime: s.endTime,
          roomId: s.roomId ?? null,
        }),
      ),
    );
  }

  /**
   * A group's lessons stay in its own branch.
   *
   * The editor only offers rooms from the right branch, but that is a
   * convenience, not a rule: without this a stale form or a direct call could
   * put Monday's lesson in a room on the other side of the city, and the
   * camera button would then offer a picture of somewhere nobody is.
   *
   * A group with no branch is left alone — it has no branch to disagree with.
   */
  private async assertRoomsInOffice(courseId: string, input: CourseSessionInputDto[]): Promise<void> {
    const roomIds = [...new Set(input.map((s) => s.roomId).filter((id): id is string => Boolean(id)))];
    if (roomIds.length === 0) return;

    const course = await this.findOne(courseId);
    if (!course.officeId) return;

    const rooms = await this.rooms.find({ where: roomIds.map((id) => ({ id })) });
    for (const room of rooms) {
      if (room.officeId !== course.officeId) {
        throw new BadRequestException(msg('session.roomNotInOffice', { room: room.name }));
      }
    }
  }

  /**
   * A group cannot be in two places at once.
   *
   * The database already refuses two sessions that start at the same minute on
   * the same day, but 15:00–16:30 and 16:00–17:30 are a different kind of
   * wrong: both would count as "live now", and the camera button would have to
   * pick one at random.
   */
  private assertNoOverlap(input: CourseSessionInputDto[]): void {
    for (const s of input) {
      if (s.endTime <= s.startTime) throw new BadRequestException(msg('session.times'));
    }
    const byDay = new Map<number, CourseSessionInputDto[]>();
    for (const s of input) byDay.set(s.dayOfWeek, [...(byDay.get(s.dayOfWeek) ?? []), s]);

    for (const slots of byDay.values()) {
      const sorted = [...slots].sort((a, b) => a.startTime.localeCompare(b.startTime));
      for (let i = 1; i < sorted.length; i++) {
        if (sorted[i].startTime < sorted[i - 1].endTime) {
          throw new BadRequestException(msg('session.overlap'));
        }
      }
    }
  }
}
