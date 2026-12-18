import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { In, IsNull, LessThanOrEqual } from 'typeorm';
import type {
  AttendanceChangeDto,
  AttendanceStatus,
  DateOnly,
  LessonDetailDto,
  LessonStudentDto,
  MoveCheckDto,
  SaveLessonAttendanceResultDto,
  StudentLessonsDto,
} from '@edu/contracts';
import { firstDayOfMonth, lastDayOfMonth, monthKeyOf } from '@edu/core';
import { msg } from '../../common/i18n';
import { ClockService } from '../../common/services/clock.service';
import { TenantContext } from '../../common/tenant/tenant-context';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import {
  AttendanceCheck,
  type Course,
  CourseAttendance,
  CourseLesson,
  CourseSession,
  Enrollment,
  Room,
  Student,
  Teacher,
  User,
} from '../../database/entities';
import { BillingTypeService } from '../finance/billing-type.service';
import { PaymentTimelineService } from '../finance/payment-timeline.service';
import { LessonGradesService, type RegisterEntry } from '../grading/lesson-grades.service';
import { LessonTypesService } from '../lesson-types/lesson-types.service';
import { PaymentStopsReader } from '../payment-stops/payment-stops.reader';
import { PaymentStopsService } from '../payment-stops/payment-stops.service';
import { isoWeekday } from '../school/school.dates';
import { attendanceClosed, attendanceClosesAt } from './attendance-close';
import type { AttendanceEntryDto, MoveLessonDto, SaveLessonAttendanceDto } from './dto/schedule.dto';
import { LessonCalendarService, type Occurrence } from './lesson-calendar.service';
import { effectiveRange, hhmm, scheduleStatus } from './lesson-dates';
import { ScheduleClashService } from './schedule-clash.service';

/** A lesson found by its identity, with whatever row has been written for it. */
interface Resolved {
  session: CourseSession;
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
 * Under Oylik attendance has no effect on money. When the centre bills Kunlik
 * and the group has lesson days, a missed lesson is "to'lanadi" (still billed)
 * or "to'lanmaydi" (its price comes off the month): Kelmadi defaults to the
 * first, Sababli to the second, and only staff with `groups.attendance` may
 * switch it; a teacher account marks the lesson and the default stands (the
 * owner's decisions). Whenever that changes, the month's recorded bill is
 * worked out again. The default is stored under Oylik too, so a later switch
 * to Kunlik finds every missed lesson already marked.
 *
 * A register may carry grades by the centre's categories (`LessonGradesService`)
 * and the lesson's type (`LessonTypesService`). They are saved with it, under
 * its rules, and change nothing about money.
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
  private readonly students: TenantRepository<Student>;
  private readonly checks: TenantRepository<AttendanceCheck>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly tenant: TenantContext,
    private readonly clock: ClockService,
    private readonly calendar: LessonCalendarService,
    private readonly clash: ScheduleClashService,
    private readonly timelines: PaymentTimelineService,
    private readonly billing: BillingTypeService,
    private readonly stops: PaymentStopsService,
    private readonly stopped: PaymentStopsReader,
    private readonly grades: LessonGradesService,
    private readonly types: LessonTypesService,
  ) {
    this.sessions = repos.forEntity(CourseSession);
    this.lessons = repos.forEntity(CourseLesson);
    this.marks = repos.forEntity(CourseAttendance);
    this.enrollments = repos.forEntity(Enrollment);
    this.rooms = repos.forEntity(Room);
    this.teachers = repos.forEntity(Teacher);
    this.users = repos.forEntity(User);
    this.students = repos.forEntity(Student);
    this.checks = repos.forEntity(AttendanceCheck);
  }

  /**
   * Whether the register is closed for the signed-in account: a centre's
   * teacher account, once the lesson's day reached 21:00 (or its end, for a
   * lesson starting at 21:00 or later). The director and staff never are; they
   * correct a closed register, and the correction is noted as filled later.
   */
  private closedForMe(occurrence: Occurrence): boolean {
    if (this.tenant.role !== 'teacher') return false;
    const now = this.clock.now();
    return attendanceClosed(occurrence, this.clock.today(now), this.clock.time(now));
  }

  /**
   * Find a lesson by `(session, original date)`. With no row it has to be a date
   * the plan really produces; a made-up date is *not found*, not a lesson nobody
   * has opened yet.
   */
  private async resolve(course: Course, sessionId: string, originalDate: DateOnly): Promise<Resolved> {
    const session = await this.sessions.findOne({
      where: { id: sessionId, courseId: course.id },
      relations: { schedule: { teacher: true }, room: true },
    });
    if (!session) throw new NotFoundException(msg('notFound.groupLesson'));

    const row = await this.lessons.findOne({
      where: { sessionId, originalDate },
      relations: { room: true, teacher: true, lessonType: true },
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

  /**
   * Everyone in the group on a date, by student id. Someone who joined later or
   * left earlier is not on it. Whoever was stopped that day for an unpaid fee
   * is apart from the register: they are in the group and cannot be marked.
   */
  private async roster(
    courseId: string,
    date: DateOnly,
  ): Promise<{ students: Map<string, string>; stopped: Map<string, string> }> {
    const [enrollments, off] = await Promise.all([
      this.enrollments.find({
        where: { courseId, enrollmentDate: LessThanOrEqual(date) },
        relations: { student: true },
      }),
      this.stopped.stoppedOn(date, [courseId]),
    ]);
    const students = new Map<string, string>();
    const stopped = new Map<string, string>();
    for (const e of enrollments) {
      if (e.endedOn !== null && e.endedOn < date) continue;
      (off.has(e.id) ? stopped : students).set(e.studentId, `${e.student.firstName} ${e.student.lastName}`.trim());
    }
    // Left and joined again on one day: the enrolment that is not stopped counts.
    for (const studentId of students.keys()) stopped.delete(studentId);
    return { students, stopped };
  }

  async detail(course: Course, sessionId: string, originalDate: DateOnly, canCharge = false): Promise<LessonDetailDto> {
    return this.toDetail(course, await this.resolve(course, sessionId, originalDate), canCharge);
  }

  private async toDetail(course: Course, { session, row, occurrence }: Resolved, canCharge = false): Promise<LessonDetailDto> {
    const today = this.clock.today();
    const [roster, marks] = await Promise.all([
      this.roster(course.id, occurrence.date),
      row ? this.marks.find({ where: { lessonId: row.id }, relations: { student: true } }) : [],
    ]);

    const students = new Map<string, LessonStudentDto>();
    for (const [studentId, fullName] of roster.students) {
      students.set(studentId, { studentId, fullName, status: null, reason: null, charged: null });
    }
    // A mark outlives the roster: someone who has since left stays on the
    // register of the lessons they were marked in.
    for (const mark of marks) {
      students.set(mark.studentId, {
        studentId: mark.studentId,
        fullName: `${mark.student.firstName} ${mark.student.lastName}`.trim(),
        status: mark.status,
        reason: mark.reason,
        charged: mark.charged,
      });
    }

    const counts = await this.calendar.countsFor(row ? [row.id] : []);
    const daily = await this.timelines.isDaily(course);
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
      stoppedStudents: [...roster.stopped]
        .filter(([studentId]) => !students.has(studentId))
        .map(([studentId, fullName]) => ({ studentId, fullName }))
        .sort((a, b) => a.fullName.localeCompare(b.fullName)),
      recordedAt: row?.attendanceCompletedAt?.toISOString() ?? null,
      recordedByName: recorder?.fullName ?? null,
      billingType: daily ? 'daily' : 'monthly',
      canCharge: canCharge && daily,
      attendanceClosesAt: attendanceClosesAt(occurrence.startTime),
      attendanceClosed: this.closedForMe(occurrence),
      grading: row ? await this.grades.ofLesson(row.id, students) : [],
      lessonType: await this.types.ofLesson(row?.lessonType),
    };
  }

  // ── Attendance ────────────────────────────────────────────────────────

  async saveAttendance(
    course: Course,
    sessionId: string,
    originalDate: DateOnly,
    { entries, grading, lessonTypeId }: SaveLessonAttendanceDto,
    canCharge = false,
  ): Promise<SaveLessonAttendanceResultDto> {
    // The 21:00 close takes the same lock, so a register saved at 20:59 is
    // either in it or refused, never lost between the two.
    await this.clash.lock();
    const resolved = await this.resolve(course, sessionId, originalDate);
    const { occurrence } = resolved;
    if (occurrence.date > this.clock.today()) throw new BadRequestException(msg('lesson.futureAttendance'));
    if (this.closedForMe(occurrence)) {
      throw new ForbiddenException(msg('attendance.closed', { time: attendanceClosesAt(occurrence.startTime) }));
    }

    const actor = this.tenant.actor;
    if (!actor) throw new BadRequestException(msg('generic.forbidden'));

    const row = resolved.row ?? (await this.lessons.save(this.newRow(course, resolved)));
    const [roster, existing] = await Promise.all([
      this.roster(course.id, occurrence.date),
      this.marks.find({ where: { lessonId: row.id }, relations: { student: true } }),
    ]);
    const before = new Map(existing.map((mark) => [mark.studentId, mark]));

    const daily = await this.timelines.isDaily(course);
    const changes: AttendanceChangeDto[] = [];
    const billed: string[] = [];
    // Everyone who may be on it, with the mark they end up with, for the grades below.
    const register = new Map<string, RegisterEntry>();
    for (const [studentId, fullName] of roster.students) register.set(studentId, { fullName, status: null });
    for (const { studentId, status, student } of existing) {
      register.set(studentId, { fullName: `${student.firstName} ${student.lastName}`.trim(), status });
    }
    for (const entry of entries) {
      const mark = before.get(entry.studentId);
      const fullName =
        roster.students.get(entry.studentId) ?? (mark ? `${mark.student.firstName} ${mark.student.lastName}`.trim() : null);
      if (fullName === null) {
        const name = roster.stopped.get(entry.studentId);
        throw new BadRequestException(name ? msg('attendance.studentStopped', { name }) : msg('lesson.studentNotInGroup'));
      }

      register.set(entry.studentId, { fullName, status: entry.status });

      // "Came" has nothing to explain, so a stale reason is not kept beside it.
      const reason = entry.status === 'present' ? null : entry.reason?.trim() || null;
      const charged = this.chargeOf(entry, mark, daily && canCharge);
      const from: AttendanceStatus | null = mark?.status ?? null;
      if (from !== entry.status) changes.push({ studentId: entry.studentId, fullName, from, to: entry.status });
      if (from === entry.status && (mark?.reason ?? null) === reason && (mark?.charged ?? null) === charged) continue;
      if ((mark?.charged === false) !== (charged === false)) billed.push(entry.studentId);

      await this.marks.save({
        ...(mark ? { id: mark.id } : {}),
        lessonId: row.id,
        studentId: entry.studentId,
        status: entry.status,
        reason,
        charged,
        recordedByType: actor.type,
        recordedById: actor.id,
      });
    }
    await this.grades.save(row.id, grading ?? undefined, register, roster.stopped);
    if (daily) await this.rebill(course.id, billed, occurrence.date);

    await this.lessons.update(row.id, {
      attendanceCompletedAt: new Date(),
      attendanceCompletedByType: actor.type,
      attendanceCompletedById: actor.id,
      ...(lessonTypeId ? { lessonTypeId: await this.types.toStore(lessonTypeId, row.lessonTypeId ?? null) } : {}),
    } as Partial<CourseLesson>);

    // A lesson its day's 21:00 close found without attendance stays skipped
    // by its teacher; the first register saved afterwards is "filled later".
    const skipped = await this.checks.findOne({ where: { sessionId, originalDate, onTime: false, filledAt: IsNull() } });
    if (skipped) {
      await this.checks.update(skipped.id, {
        filledAt: this.clock.now(),
        filledByType: actor.type,
        filledById: actor.id,
      } as Partial<AttendanceCheck>);
    }

    return { lesson: await this.detail(course, sessionId, originalDate, canCharge), changes };
  }

  /**
   * To'lanadi or to'lanmaydi for one mark. Someone who came has neither. A
   * missed lesson takes the choice when the person may make it, keeps the one
   * it had while the mark stays the same, and otherwise gets the default.
   */
  private chargeOf(entry: AttendanceEntryDto, mark: CourseAttendance | undefined, mayChoose: boolean): boolean | null {
    if (entry.status !== 'absent' && entry.status !== 'excused') return null;
    if (mayChoose && typeof entry.charged === 'boolean') return entry.charged;
    if (mark && mark.status === entry.status && mark.charged !== null) return mark.charged;
    return entry.status === 'absent';
  }

  /**
   * Work the recorded bill out again for the month of a lesson whose money side
   * changed, and let back a stopped student whom that leaves owing nothing late.
   */
  private async rebill(courseId: string, studentIds: string[], date: DateOnly): Promise<void> {
    for (const studentId of new Set(studentIds)) {
      await this.timelines.recalculate({ studentId, courseId }, { onlyMonth: monthKeyOf(date) });
      await this.stops.refresh({ studentId, courseId });
    }
  }

  /**
   * Switch one missed lesson between to'lanadi and to'lanmaydi, from the
   * register's summary or a student's own calendar, without retaking the
   * register. Only in a Kunlik group, only on a lesson that was missed.
   */
  async setCharge(
    course: Course,
    sessionId: string,
    originalDate: DateOnly,
    studentId: string,
    charged: boolean,
  ): Promise<{ lesson: LessonDetailDto; studentName: string; from: boolean }> {
    if (!(await this.timelines.isDaily(course))) throw new BadRequestException(msg('billing.notDaily'));
    const { row, occurrence } = await this.resolve(course, sessionId, originalDate);
    const mark = row ? await this.marks.findOne({ where: { lessonId: row.id, studentId }, relations: { student: true } }) : null;
    if (!mark || (mark.status !== 'absent' && mark.status !== 'excused')) {
      throw new BadRequestException(msg('billing.notMissed'));
    }
    const from = mark.charged ?? mark.status === 'absent';
    if (from !== charged) {
      await this.marks.update(mark.id, { charged } as Partial<CourseAttendance>);
      await this.rebill(course.id, [studentId], occurrence.date);
    }
    return {
      lesson: await this.detail(course, sessionId, originalDate, true),
      studentName: `${mark.student.firstName} ${mark.student.lastName}`.trim(),
      from,
    };
  }

  /**
   * A course centre student's lessons in one month, in every group they were
   * in that month and only while they were in it, with their marks. The same
   * lessons the group's calendar shows (`LessonCalendarService`), so the two
   * cannot disagree.
   */
  async studentLessons(studentId: string, month: string): Promise<Omit<StudentLessonsDto, 'canCharge'>> {
    // A student that is not here is not found, not a student with no lessons.
    if (!(await this.students.exists({ id: studentId }))) throw new NotFoundException(msg('notFound.student'));
    const today = this.clock.today();
    const from = firstDayOfMonth(month);
    const to = lastDayOfMonth(month);
    const enrollments = (await this.enrollments.find({ where: { studentId }, relations: { course: true } })).filter(
      (e) => e.enrollmentDate <= to && (e.endedOn === null || e.endedOn >= from),
    );
    if (enrollments.length === 0) return { month, today, groups: [] };

    const courseIds = [...new Set(enrollments.map((e) => e.courseId))];
    const { lessons } = await this.calendar.between(from, to, courseIds);
    const inGroup = (courseId: string, date: DateOnly) =>
      enrollments.filter((e) => e.courseId === courseId && e.enrollmentDate <= date && (e.endedOn === null || e.endedOn >= date));
    const mine = lessons.filter((l) => inGroup(l.courseId, l.date).length > 0);
    const isStopped = await this.stopped.stoppedDaysOf(studentId);

    const lessonIds = mine.flatMap((l) => (l.lessonId ? [l.lessonId] : []));
    const marks = lessonIds.length ? await this.marks.find({ where: { studentId, lessonId: In(lessonIds) } }) : [];
    const markOf = new Map(marks.map((m) => [m.lessonId, m]));

    const type = await this.billing.current();
    const groups = new Map<string, StudentLessonsDto['groups'][number]>();
    for (const e of enrollments) {
      if (!groups.has(e.courseId)) {
        groups.set(e.courseId, {
          courseId: e.courseId,
          courseName: e.course.name,
          billingType: BillingTypeService.dailyUnder(type, e.course) ? 'daily' : 'monthly',
          lessons: [],
        });
      }
    }
    for (const l of mine.sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))) {
      const mark = l.lessonId ? markOf.get(l.lessonId) : undefined;
      groups.get(l.courseId)?.lessons.push({
        sessionId: l.sessionId,
        originalDate: l.originalDate,
        date: l.date,
        startTime: l.startTime,
        endTime: l.endTime,
        color: l.color,
        status: mark?.status ?? null,
        reason: mark?.reason ?? null,
        charged: mark?.charged ?? null,
        // Why there is no mark, and only where one could have been.
        stopped: !mark && l.date <= today && inGroup(l.courseId, l.date).every((e) => isStopped(e.id, l.date)),
      });
    }
    return { month, today, groups: [...groups.values()].sort((a, b) => a.courseName.localeCompare(b.courseName)) };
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
    // A new student's first month falls due after their third lesson, wherever it moved.
    await this.stops.refresh({ courseId: course.id });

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
