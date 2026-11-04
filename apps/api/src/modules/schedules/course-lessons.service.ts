import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { In, LessThanOrEqual } from 'typeorm';
import type {
  AttendanceChangeDto,
  AttendanceStatus,
  DateOnly,
  LessonDetailDto,
  LessonStudentDto,
  MoveCheckDto,
  SaveLessonAttendanceResultDto,
} from '@edu/contracts';
import { msg } from '../../common/i18n';
import { ClockService } from '../../common/services/clock.service';
import { TenantContext } from '../../common/tenant/tenant-context';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import {
  type Course,
  CourseAttendance,
  CourseLesson,
  type CourseSchedule,
  CourseSession,
  Enrollment,
  Room,
  Teacher,
  User,
} from '../../database/entities';
import { isoWeekday } from '../school/school.dates';
import type { AttendanceEntryDto, MoveLessonDto } from './dto/schedule.dto';
import { LessonCalendarService, type Occurrence } from './lesson-calendar.service';
import { effectiveRange, hhmm, scheduleStatus } from './lesson-dates';
import { ScheduleClashService } from './schedule-clash.service';

/** A slot lessons come from. A private school's weekly list has no schedule, and no lessons. */
type ScheduledSession = CourseSession & { schedule: CourseSchedule; scheduleId: string };

/** A lesson found by its identity, with whatever row has been written for it. */
interface Resolved {
  session: ScheduledSession;
  row: CourseLesson | null;
  occurrence: Occurrence;
}

const personName = (p: { firstName: string; lastName: string } | null | undefined): string | null =>
  p ? `${p.firstName} ${p.lastName}`.trim() : null;

/**
 * One lesson: opening it, marking it, moving it.
 *
 * A lesson's row is written the first time attendance is saved or it is moved;
 * until then the lesson is only what the schedule says.
 *
 * Attendance has no effect on money. Fees are monthly, and neither a mark nor a
 * move changes what anyone owes.
 */
@Injectable()
export class CourseLessonsService {
  private readonly sessions: TenantRepository<CourseSession>;
  private readonly lessons: TenantRepository<CourseLesson>;
  private readonly marks: TenantRepository<CourseAttendance>;
  private readonly enrollments: TenantRepository<Enrollment>;
  private readonly rooms: TenantRepository<Room>;
  private readonly teachers: TenantRepository<Teacher>;
  private readonly users: TenantRepository<User>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly tenant: TenantContext,
    private readonly clock: ClockService,
    private readonly calendar: LessonCalendarService,
    private readonly clash: ScheduleClashService,
  ) {
    this.sessions = repos.forEntity(CourseSession);
    this.lessons = repos.forEntity(CourseLesson);
    this.marks = repos.forEntity(CourseAttendance);
    this.enrollments = repos.forEntity(Enrollment);
    this.rooms = repos.forEntity(Room);
    this.teachers = repos.forEntity(Teacher);
    this.users = repos.forEntity(User);
  }

  /**
   * Find a lesson by `(session, original date)`. With no row it has to be a date
   * the plan really produces; a made-up date is *not found*, not a lesson nobody
   * has opened yet.
   */
  private async resolve(course: Course, sessionId: string, originalDate: DateOnly): Promise<Resolved> {
    const found = await this.sessions.findOne({
      where: { id: sessionId, courseId: course.id },
      relations: { schedule: { teacher: true }, room: true },
    });
    if (!found?.schedule) throw new NotFoundException(msg('notFound.groupLesson'));
    const session = found as ScheduledSession;

    const row = await this.lessons.findOne({
      where: { sessionId, originalDate },
      relations: { room: true, teacher: true },
    });
    if (!row) {
      const range = effectiveRange(session.schedule, course);
      const planned =
        isoWeekday(originalDate) === session.dayOfWeek &&
        originalDate >= range.from &&
        (range.to === null || originalDate <= range.to);
      if (!planned) throw new NotFoundException(msg('notFound.groupLesson'));
    }

    const schedule = session.schedule;
    const occurrence: Occurrence = {
      courseId: course.id,
      courseName: course.name,
      courseActive: course.isActive,
      scheduleId: schedule.id,
      scheduleCreatedAt: schedule.createdAt,
      color: schedule.color,
      sessionId,
      originalDate,
      date: row?.date ?? originalDate,
      startTime: hhmm(row?.startTime ?? session.startTime),
      endTime: hhmm(row?.endTime ?? session.endTime),
      roomId: row ? row.roomId : session.roomId,
      roomName: row ? (row.room?.name ?? null) : (session.room?.name ?? null),
      teacherId: row ? row.teacherId : schedule.teacherId,
      teacherName: row ? personName(row.teacher) : personName(schedule.teacher),
      moved: Boolean(row?.movedAt),
      reason: row?.moveReason ?? null,
      lessonId: row?.id ?? null,
      attendanceCompletedAt: row?.attendanceCompletedAt ?? null,
    };
    return { session, row, occurrence };
  }

  /** Everyone in the group on a date. Someone who joined later or left earlier is not on it. */
  private async roster(courseId: string, date: DateOnly): Promise<Map<string, string>> {
    const enrollments = await this.enrollments.find({
      where: { courseId, enrollmentDate: LessThanOrEqual(date) },
      relations: { student: true },
    });
    return new Map(
      enrollments
        .filter((e) => e.endedOn === null || e.endedOn >= date)
        .map((e) => [e.studentId, `${e.student.firstName} ${e.student.lastName}`.trim()]),
    );
  }

  async detail(course: Course, sessionId: string, originalDate: DateOnly): Promise<LessonDetailDto> {
    return this.toDetail(course, await this.resolve(course, sessionId, originalDate));
  }

  private async toDetail(course: Course, { session, row, occurrence }: Resolved): Promise<LessonDetailDto> {
    const today = this.clock.today();
    const [roster, marks] = await Promise.all([
      this.roster(course.id, occurrence.date),
      row ? this.marks.find({ where: { lessonId: row.id }, relations: { student: true } }) : [],
    ]);

    const students = new Map<string, LessonStudentDto>();
    for (const [studentId, fullName] of roster) {
      students.set(studentId, { studentId, fullName, status: null, reason: null });
    }
    // A mark outlives the roster: someone who has since left stays on the
    // register of the lessons they were marked in.
    for (const mark of marks) {
      students.set(mark.studentId, {
        studentId: mark.studentId,
        fullName: `${mark.student.firstName} ${mark.student.lastName}`.trim(),
        status: mark.status,
        reason: mark.reason,
      });
    }

    const counts = await this.calendar.countsFor(row ? [row.id] : []);
    const recordedById = row?.attendanceCompletedById;
    const recorder =
      recordedById && row?.attendanceCompletedByType === 'user' ? await this.users.findOneById(recordedById) : null;

    return {
      today,
      courseId: course.id,
      courseName: course.name,
      lesson: this.calendar.toDto(occurrence, counts, today),
      scheduleStatus: scheduleStatus(session.schedule, course, today),
      students: [...students.values()].sort((a, b) => a.fullName.localeCompare(b.fullName)),
      recordedAt: row?.attendanceCompletedAt?.toISOString() ?? null,
      recordedByName: recorder?.fullName ?? null,
    };
  }

  // ── Attendance ────────────────────────────────────────────────────────

  async saveAttendance(
    course: Course,
    sessionId: string,
    originalDate: DateOnly,
    entries: AttendanceEntryDto[],
  ): Promise<SaveLessonAttendanceResultDto> {
    await this.clash.lock();
    const resolved = await this.resolve(course, sessionId, originalDate);
    const { occurrence } = resolved;
    if (occurrence.date > this.clock.today()) throw new BadRequestException(msg('lesson.futureAttendance'));

    const actor = this.tenant.actor;
    if (!actor) throw new BadRequestException(msg('generic.forbidden'));

    const row = resolved.row ?? (await this.lessons.save(this.newRow(course, resolved)));
    const [roster, existing] = await Promise.all([
      this.roster(course.id, occurrence.date),
      this.marks.find({ where: { lessonId: row.id }, relations: { student: true } }),
    ]);
    const before = new Map(existing.map((mark) => [mark.studentId, mark]));

    const changes: AttendanceChangeDto[] = [];
    for (const entry of entries) {
      const mark = before.get(entry.studentId);
      const fullName = roster.get(entry.studentId) ?? (mark ? `${mark.student.firstName} ${mark.student.lastName}`.trim() : null);
      if (fullName === null) throw new BadRequestException(msg('lesson.studentNotInGroup'));

      // "Came" has nothing to explain, so a stale reason is not kept beside it.
      const reason = entry.status === 'present' ? null : entry.reason?.trim() || null;
      const from: AttendanceStatus | null = mark?.status ?? null;
      if (from !== entry.status) changes.push({ studentId: entry.studentId, fullName, from, to: entry.status });
      if (from === entry.status && (mark?.reason ?? null) === reason) continue;

      await this.marks.save({
        ...(mark ? { id: mark.id } : {}),
        lessonId: row.id,
        studentId: entry.studentId,
        status: entry.status,
        reason,
        recordedByType: actor.type,
        recordedById: actor.id,
      });
    }

    await this.lessons.update(row.id, {
      attendanceCompletedAt: new Date(),
      attendanceCompletedByType: actor.type,
      attendanceCompletedById: actor.id,
    } as Partial<CourseLesson>);

    return { lesson: await this.detail(course, sessionId, originalDate), changes };
  }

  private newRow(course: Course, { session, occurrence }: Resolved): CourseLesson {
    return this.lessons.create({
      courseId: course.id,
      scheduleId: session.scheduleId,
      sessionId: session.id,
      originalDate: occurrence.originalDate,
      date: occurrence.date,
      startTime: occurrence.startTime,
      endTime: occurrence.endTime,
      roomId: occurrence.roomId,
      teacherId: occurrence.teacherId,
    });
  }

  // ── Moving one lesson ─────────────────────────────────────────────────

  private async assertMovable(course: Course, resolved: Resolved): Promise<void> {
    const today = this.clock.today();
    const { occurrence, session } = resolved;
    // It already happened on that date, so moving it would make the record wrong.
    if (occurrence.attendanceCompletedAt) throw new ConflictException(msg('lesson.hasAttendance'));
    const status = scheduleStatus(session.schedule, course, today);
    // An upcoming schedule is edited whole. An ended one is a record, except
    // for a lesson moved out of it that has yet to happen.
    if (status === 'upcoming') throw new ConflictException(msg('lesson.scheduleNotStarted'));
    if (status === 'ended' && occurrence.date < today) throw new ConflictException(msg('lesson.scheduleEnded'));
  }

  private async assertTarget(course: Course, dto: MoveLessonDto): Promise<void> {
    if (dto.endTime <= dto.startTime) throw new BadRequestException(msg('session.times'));
    const outside =
      (course.startDate !== null && dto.date < course.startDate) ||
      (course.endDate !== null && dto.date > course.endDate);
    if (outside) throw new BadRequestException(msg('lesson.outsideGroup'));

    if (dto.teacherId && !(await this.teachers.exists({ id: dto.teacherId }))) {
      throw new BadRequestException(msg('notFound.teacher'));
    }
    if (dto.roomId) {
      const room = await this.rooms.findOneById(dto.roomId);
      if (!room) throw new BadRequestException(msg('notFound.room'));
      if (course.officeId && room.officeId !== course.officeId) {
        throw new BadRequestException(msg('session.roomNotInOffice', { room: room.name }));
      }
    }
  }

  async checkMove(course: Course, sessionId: string, originalDate: DateOnly, dto: MoveLessonDto): Promise<MoveCheckDto> {
    const resolved = await this.resolve(course, sessionId, originalDate);
    await this.assertMovable(course, resolved);
    await this.assertTarget(course, dto);
    return { conflicts: await this.conflictsFor(course, sessionId, originalDate, dto) };
  }

  private conflictsFor(course: Course, sessionId: string, originalDate: DateOnly, dto: MoveLessonDto) {
    return this.clash.conflicts(
      course.id,
      [
        {
          date: dto.date,
          startTime: dto.startTime,
          endTime: dto.endTime,
          teacherId: dto.teacherId ?? null,
          roomId: dto.roomId ?? null,
        },
      ],
      (lesson) => lesson.sessionId === sessionId && lesson.originalDate === originalDate,
    );
  }

  /**
   * Only this lesson moves. Moved back to exactly what the plan says, its row
   * has nothing left to record and is removed, so the lesson is an ordinary one
   * again.
   */
  async move(
    course: Course,
    sessionId: string,
    originalDate: DateOnly,
    dto: MoveLessonDto,
  ): Promise<LessonDetailDto & { previousDate: DateOnly }> {
    await this.clash.lock();
    const resolved = await this.resolve(course, sessionId, originalDate);
    await this.assertMovable(course, resolved);
    await this.assertTarget(course, dto);
    this.clash.refuse(await this.conflictsFor(course, sessionId, originalDate, dto));

    const { session, row, occurrence } = resolved;
    const roomId = dto.roomId ?? null;
    const teacherId = dto.teacherId ?? null;
    const asPlanned =
      dto.date === originalDate &&
      dto.startTime === hhmm(session.startTime) &&
      dto.endTime === hhmm(session.endTime) &&
      roomId === session.roomId &&
      teacherId === session.schedule.teacherId;

    if (asPlanned) {
      if (row) await this.lessons.delete(row.id);
    } else {
      const actor = this.tenant.actor;
      await this.lessons.save({
        ...(row ? { id: row.id } : this.newRow(course, resolved)),
        date: dto.date,
        startTime: dto.startTime,
        endTime: dto.endTime,
        roomId,
        teacherId,
        movedAt: new Date(),
        moveReason: dto.reason?.trim() || null,
        movedByType: actor?.type ?? null,
        movedById: actor?.id ?? null,
      });
    }

    return { ...(await this.detail(course, sessionId, originalDate)), previousDate: occurrence.date };
  }

  /** Active enrollments per group, for a teacher's list of their groups. */
  async studentCounts(courseIds: string[]): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    if (courseIds.length === 0) return counts;
    const rows = await this.enrollments.find({
      where: { courseId: In(courseIds), status: 'active' },
      select: { id: true, courseId: true },
    });
    for (const row of rows) counts.set(row.courseId, (counts.get(row.courseId) ?? 0) + 1);
    return counts;
  }
}
