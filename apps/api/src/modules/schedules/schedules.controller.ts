import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { msg } from '../../common/i18n';
import { can } from '@edu/contracts';
import type {
  LessonDetailDto,
  MyLessonsDto,
  SaveLessonAttendanceResultDto,
  ScheduleDto,
  StudentLessonsDto,
} from '@edu/contracts';
import { AuditLog } from '../../common/audit/audit.decorator';
import { CentreOnly, Permission } from '../../common/decorators/access.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ClockService } from '../../common/services/clock.service';
import { IsoDatePipe } from '../../common/validators/iso-date.pipe';
import type { AuthenticatedPrincipal } from '../auth/jwt.types';
import { GroupAccessService } from '../courses/group-access.service';
import { attendanceClosed, attendanceClosesAt } from './attendance-close';
import { CourseLessonsService } from './course-lessons.service';
import {
  CalendarQueryDto,
  ChangeScheduleDto,
  CreateScheduleDto,
  LessonChargeDto,
  MoveLessonDto,
  SaveLessonAttendanceDto,
} from './dto/schedule.dto';
import { LessonCalendarService } from './lesson-calendar.service';
import { SchedulesService } from './schedules.service';

/** The values `describeActivity` rebuilds a schedule's history line from. */
const scheduleMeta = (s: ScheduleDto) => ({
  days: [...new Set(s.slots.map((slot) => slot.dayOfWeek))].join(','),
  time: [...new Set(s.slots.map((slot) => `${slot.startTime}–${slot.endTime}`))].join(', '),
});

/**
 * Whether this person may switch a missed lesson between to'lanadi and
 * to'lanmaydi: staff who take a group's register, never a teacher account,
 * whatever its role opens (the owner's decision).
 */
const mayCharge = (who: AuthenticatedPrincipal): boolean =>
  who.role !== 'teacher' && can(who.grants, 'groups.attendance');

const describeSchedule = (verb: string) => (s: ScheduleDto) => ({
  entityId: s.courseId,
  entityName: s.courseName,
  description: `${verb} a schedule of group "${s.courseName}"`,
  metadata: { ...scheduleMeta(s), from: s.startDate },
});

/**
 * A group's schedules and its lessons, at a course centre. A private school's
 * groups keep a plain weekly list instead, edited with the group.
 *
 * History lines hang off the group (`entityType: 'course'`), so all of this
 * appears on the group's activity tab. Every route goes through
 * `GroupAccessService` first, which is what limits a teacher account to its own
 * groups: another group answers *not found*.
 */
@CentreOnly()
@Controller('courses/:courseId')
export class SchedulesController {
  constructor(
    private readonly access: GroupAccessService,
    private readonly schedules: SchedulesService,
    private readonly lessons: CourseLessonsService,
    private readonly calendar: LessonCalendarService,
  ) {}

  @Get('calendar')
  @Permission('groups.view', 'myLessons.view')
  async month(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Query() query: CalendarQueryDto,
    @CurrentUser() who: AuthenticatedPrincipal,
  ) {
    return this.calendar.month(await this.access.requireReadable(courseId, who), query.month);
  }

  @Get('schedules')
  @Permission('groups.view', 'myLessons.view')
  async list(@Param('courseId', ParseUUIDPipe) courseId: string, @CurrentUser() who: AuthenticatedPrincipal) {
    return this.schedules.list(await this.access.requireReadable(courseId, who));
  }

  @Post('schedules/preview')
  @Permission('groups.schedules')
  async preview(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Body() dto: CreateScheduleDto,
    @CurrentUser() who: AuthenticatedPrincipal,
  ) {
    return this.schedules.preview(await this.access.requireReadable(courseId, who), dto);
  }

  @Post('schedules')
  @Permission('groups.schedules')
  @AuditLog({ entityType: 'course', action: 'schedule_add', describe: describeSchedule('Added') })
  async create(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Body() dto: CreateScheduleDto,
    @CurrentUser() who: AuthenticatedPrincipal,
  ) {
    return this.schedules.create(await this.access.requireReadable(courseId, who), dto);
  }

  @Post('schedules/:id/preview')
  @Permission('groups.schedules')
  async previewEdit(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateScheduleDto,
    @CurrentUser() who: AuthenticatedPrincipal,
  ) {
    return this.schedules.preview(await this.access.requireReadable(courseId, who), dto, id);
  }

  @Patch('schedules/:id')
  @Permission('groups.schedules')
  @AuditLog({ entityType: 'course', action: 'schedule_edit', describe: describeSchedule('Edited') })
  async update(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateScheduleDto,
    @CurrentUser() who: AuthenticatedPrincipal,
  ) {
    return this.schedules.update(await this.access.requireReadable(courseId, who), id, dto);
  }

  @Delete('schedules/:id')
  @Permission('groups.schedules')
  @AuditLog({ entityType: 'course', action: 'schedule_delete', describe: describeSchedule('Deleted') })
  async remove(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() who: AuthenticatedPrincipal,
  ) {
    return this.schedules.remove(await this.access.requireReadable(courseId, who), id);
  }

  @Post('schedules/:id/change/preview')
  @Permission('groups.schedules')
  async previewChange(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeScheduleDto,
    @CurrentUser() who: AuthenticatedPrincipal,
  ) {
    return this.schedules.previewChange(await this.access.requireReadable(courseId, who), id, dto);
  }

  @Post('schedules/:id/change')
  @Permission('groups.schedules')
  @AuditLog({ entityType: 'course', action: 'schedule_change', describe: describeSchedule('Changed') })
  async change(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeScheduleDto,
    @CurrentUser() who: AuthenticatedPrincipal,
  ) {
    return this.schedules.change(await this.access.requireReadable(courseId, who), id, dto);
  }

  // ── One lesson ────────────────────────────────────────────────────────

  @Get('lessons/:sessionId/:date')
  @Permission('groups.view', 'myLessons.view')
  async lesson(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Param('date', IsoDatePipe) date: string,
    @CurrentUser() who: AuthenticatedPrincipal,
  ) {
    return this.lessons.detail(await this.access.requireReadable(courseId, who), sessionId, date, mayCharge(who));
  }

  @Put('lessons/:sessionId/:date/attendance')
  @Permission('groups.attendance', 'myLessons.attendance')
  @AuditLog({
    entityType: 'course',
    action: 'attendance_save',
    describe: (r: SaveLessonAttendanceResultDto) => {
      const marks = r.lesson.students.filter((s) => s.status !== null);
      const came = marks.filter((s) => s.status === 'present' || s.status === 'late').length;
      return {
        entityId: r.lesson.courseId,
        entityName: r.lesson.courseName,
        description: `Took attendance in group "${r.lesson.courseName}" for ${r.lesson.lesson.date}: ${came} of ${marks.length} came`,
        metadata: { date: r.lesson.lesson.date, came, total: marks.length, changed: r.changes.length },
      };
    },
  })
  async saveAttendance(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Param('date', IsoDatePipe) date: string,
    @Body() dto: SaveLessonAttendanceDto,
    @CurrentUser() who: AuthenticatedPrincipal,
  ) {
    const course = await this.access.requireReadable(courseId, who);
    return this.lessons.saveAttendance(course, sessionId, date, dto.entries, mayCharge(who), dto.grading ?? undefined);
  }

  /** To'lanadi / to'lanmaydi on one missed lesson in a Kunlik group, without retaking the register. */
  @Put('lessons/:sessionId/:date/charge')
  @Permission('groups.attendance')
  @AuditLog({
    entityType: 'course',
    action: 'lesson_charge',
    describe: (r: { lesson: LessonDetailDto; studentName: string; charged: boolean }) => ({
      entityId: r.lesson.courseId,
      entityName: r.lesson.courseName,
      description: `Marked ${r.studentName}'s missed lesson in group "${r.lesson.courseName}" on ${r.lesson.lesson.date} as ${
        r.charged ? 'paid' : 'unpaid'
      }`,
      metadata: { date: r.lesson.lesson.date, student: r.studentName, charged: r.charged },
    }),
  })
  async setCharge(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Param('date', IsoDatePipe) date: string,
    @Body() dto: LessonChargeDto,
    @CurrentUser() who: AuthenticatedPrincipal,
  ) {
    if (!mayCharge(who)) throw new ForbiddenException(msg('generic.forbidden'));
    const course = await this.access.requireReadable(courseId, who);
    const result = await this.lessons.setCharge(course, sessionId, date, dto.studentId, dto.charged);
    return { ...result, charged: dto.charged };
  }

  @Post('lessons/:sessionId/:date/move/check')
  @Permission('groups.schedules')
  async checkMove(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Param('date', IsoDatePipe) date: string,
    @Body() dto: MoveLessonDto,
    @CurrentUser() who: AuthenticatedPrincipal,
  ) {
    return this.lessons.checkMove(await this.access.requireReadable(courseId, who), sessionId, date, dto);
  }

  @Post('lessons/:sessionId/:date/move')
  @Permission('groups.schedules')
  @AuditLog({
    entityType: 'course',
    action: 'lesson_move',
    describe: (r: LessonDetailDto & { previousDate: string }) => ({
      entityId: r.courseId,
      entityName: r.courseName,
      description: `Moved a lesson of group "${r.courseName}" from ${r.previousDate} to ${r.lesson.date}`,
      metadata: {
        date: r.previousDate,
        newDate: r.lesson.date,
        time: `${r.lesson.startTime}–${r.lesson.endTime}`,
        reason: r.lesson.reason ?? '',
      },
    }),
  })
  async move(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Param('date', IsoDatePipe) date: string,
    @Body() dto: MoveLessonDto,
    @CurrentUser() who: AuthenticatedPrincipal,
  ) {
    return this.lessons.move(await this.access.requireReadable(courseId, who), sessionId, date, dto);
  }
}

/** A teacher's own day, and the groups it belongs to. */
@CentreOnly()
@Controller('my-lessons')
export class MyLessonsController {
  constructor(
    private readonly access: GroupAccessService,
    private readonly lessons: CourseLessonsService,
    private readonly calendar: LessonCalendarService,
    private readonly clock: ClockService,
  ) {}

  @Get()
  @Permission('myLessons.view')
  async home(@CurrentUser() who: AuthenticatedPrincipal): Promise<MyLessonsDto> {
    const now = this.clock.now();
    const today = this.clock.today(now);
    const time = this.clock.time(now);
    const teacher = await this.access.currentTeacher();
    if (!teacher) return { today, fullName: '', lessons: [], groups: [] };

    const ids = await this.access.groupsOf(teacher.id);
    const [courses, students, { lessons }] = await Promise.all([
      this.access.findActive(ids),
      this.lessons.studentCounts(ids),
      this.calendar.between(today, today, ids),
    ]);
    // Their own lessons; one with no teacher named still needs somebody to mark it.
    const mine = lessons.filter((l) => l.teacherId === teacher.id || l.teacherId === null);
    const counts = await this.calendar.countsFor(mine.flatMap((l) => (l.lessonId ? [l.lessonId] : [])));

    return {
      today,
      fullName: `${teacher.firstName} ${teacher.lastName}`.trim(),
      lessons: mine.map((l) => ({
        ...this.calendar.toDto(l, counts, today),
        courseId: l.courseId,
        courseName: l.courseName,
        attendanceClosesAt: attendanceClosesAt(l.startTime),
        // Closed for a teacher account only (the 21:00 close).
        attendanceClosed: who.role === 'teacher' && attendanceClosed(l, today, time),
      })),
      groups: courses.map((c) => ({ id: c.id, name: c.name, studentCount: students.get(c.id) ?? 0 })),
    };
  }
}

/**
 * A course centre student's own lessons, for the calendar on their page:
 * every group they were in that month, with their marks, and whether the
 * reader may switch a missed lesson's money side.
 */
@CentreOnly()
@Controller('students/:studentId/lessons')
export class StudentLessonsController {
  constructor(
    private readonly lessons: CourseLessonsService,
    private readonly clock: ClockService,
  ) {}

  @Get()
  @Permission('students.view')
  async list(
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Query() query: CalendarQueryDto,
    @CurrentUser() who: AuthenticatedPrincipal,
  ): Promise<StudentLessonsDto> {
    const month = query.month ?? this.clock.currentMonthKey();
    return { ...(await this.lessons.studentLessons(studentId, month)), canCharge: mayCharge(who) };
  }
}
