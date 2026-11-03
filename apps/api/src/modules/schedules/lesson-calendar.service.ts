import { Injectable } from '@nestjs/common';
import { addMonths, currentDate, firstDayOfMonth, lastDayOfMonth, monthKeyOf } from '@edu/core';
import type {
  AttendanceCountsDto,
  AttendanceStatus,
  CalendarLessonDto,
  CalendarMonthDto,
  DateOnly,
  LessonState,
} from '@edu/contracts';
import { ClockService } from '../../common/services/clock.service';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import type { Course } from '../../database/entities';
import { CourseAttendance, CourseLesson, CourseSchedule } from '../../database/entities';
import { toNumber } from '../../database/transformers';
import { effectiveRange, hhmm, slotDates } from './lesson-dates';

const personName = (p: { firstName: string; lastName: string } | null | undefined): string | null =>
  p ? `${p.firstName} ${p.lastName}`.trim() : null;

/** One lesson as it really stands, whether or not a row was ever written for it. */
export interface Occurrence {
  courseId: string;
  courseName: string;
  courseActive: boolean;
  scheduleId: string;
  scheduleCreatedAt: Date;
  color: number;
  sessionId: string;
  originalDate: DateOnly;
  date: DateOnly;
  startTime: string;
  endTime: string;
  roomId: string | null;
  roomName: string | null;
  teacherId: string | null;
  teacherName: string | null;
  moved: boolean;
  reason: string | null;
  lessonId: string | null;
  attendanceCompletedAt: Date | null;
}

export interface MovedAway {
  courseId: string;
  sessionId: string;
  scheduleId: string;
  originalDate: DateOnly;
  movedTo: DateOnly;
  color: number;
}

/**
 * Lessons, worked out.
 *
 * The schedules say which dates exist, and `course_lessons` overrides the few
 * where something has happened. Everything that asks "what lessons are there"
 * — the calendar, the clash check, the cameras, a teacher's day — asks here, so
 * they cannot disagree about where a moved lesson is.
 */
@Injectable()
export class LessonCalendarService {
  private readonly schedules: TenantRepository<CourseSchedule>;
  private readonly lessons: TenantRepository<CourseLesson>;
  private readonly marks: TenantRepository<CourseAttendance>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly clock: ClockService,
  ) {
    this.schedules = repos.forEntity(CourseSchedule);
    this.lessons = repos.forEntity(CourseLesson);
    this.marks = repos.forEntity(CourseAttendance);
  }

  /** Every lesson between two dates, across the given groups or the whole organization. */
  async between(
    from: DateOnly,
    to: DateOnly,
    courseIds?: string[],
  ): Promise<{ lessons: Occurrence[]; movedAway: MovedAway[] }> {
    if (courseIds && courseIds.length === 0) return { lessons: [], movedAway: [] };

    const scheduleQuery = this.schedules
      .createQueryBuilder('s')
      .innerJoinAndSelect('s.course', 'c')
      .innerJoinAndSelect('s.sessions', 'ss')
      .leftJoinAndSelect('ss.room', 'r')
      .leftJoinAndSelect('s.teacher', 't')
      .andWhere('s.start_date <= :to', { to })
      .andWhere('(s.end_date IS NULL OR s.end_date >= :from)', { from });
    const rowQuery = this.lessons
      .createQueryBuilder('l')
      .innerJoinAndSelect('l.course', 'c')
      .innerJoinAndSelect('l.schedule', 's')
      .leftJoinAndSelect('l.room', 'r')
      .leftJoinAndSelect('l.teacher', 't')
      .andWhere('(l.date BETWEEN :from AND :to OR l.original_date BETWEEN :from AND :to)', { from, to });
    if (courseIds) {
      scheduleQuery.andWhere('s.course_id IN (:...courseIds)', { courseIds });
      rowQuery.andWhere('l.course_id IN (:...courseIds)', { courseIds });
    }
    const [schedules, rows] = await Promise.all([scheduleQuery.getMany(), rowQuery.getMany()]);

    const written = new Set(rows.map((row) => `${row.sessionId}|${row.originalDate}`));
    const lessons: Occurrence[] = [];
    const movedAway: MovedAway[] = [];

    for (const schedule of schedules) {
      const range = effectiveRange(schedule, schedule.course);
      const start = range.from > from ? range.from : from;
      const end = range.to !== null && range.to < to ? range.to : to;
      for (const session of schedule.sessions) {
        for (const date of slotDates(session.dayOfWeek, start, end)) {
          if (written.has(`${session.id}|${date}`)) continue;
          lessons.push({
            courseId: schedule.courseId,
            courseName: schedule.course.name,
            courseActive: schedule.course.isActive,
            scheduleId: schedule.id,
            scheduleCreatedAt: schedule.createdAt,
            color: schedule.color,
            sessionId: session.id,
            originalDate: date,
            date,
            startTime: hhmm(session.startTime),
            endTime: hhmm(session.endTime),
            roomId: session.roomId,
            roomName: session.room?.name ?? null,
            teacherId: schedule.teacherId,
            teacherName: personName(schedule.teacher),
            moved: false,
            reason: null,
            lessonId: null,
            attendanceCompletedAt: null,
          });
        }
      }
    }

    for (const row of rows) {
      if (row.date >= from && row.date <= to) {
        lessons.push({
          courseId: row.courseId,
          courseName: row.course.name,
          courseActive: row.course.isActive,
          scheduleId: row.scheduleId,
          scheduleCreatedAt: row.schedule.createdAt,
          color: row.schedule.color,
          sessionId: row.sessionId,
          originalDate: row.originalDate,
          date: row.date,
          startTime: hhmm(row.startTime),
          endTime: hhmm(row.endTime),
          roomId: row.roomId,
          roomName: row.room?.name ?? null,
          teacherId: row.teacherId,
          teacherName: personName(row.teacher),
          moved: row.movedAt !== null,
          reason: row.moveReason,
          lessonId: row.id,
          attendanceCompletedAt: row.attendanceCompletedAt,
        });
      }
      if (row.originalDate !== row.date && row.originalDate >= from && row.originalDate <= to) {
        movedAway.push({
          courseId: row.courseId,
          sessionId: row.sessionId,
          scheduleId: row.scheduleId,
          originalDate: row.originalDate,
          movedTo: row.date,
          color: row.schedule.color,
        });
      }
    }

    lessons.sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
    return { lessons, movedAway };
  }

  /** How many of each mark every given lesson has, in one query. */
  async countsFor(lessonIds: string[]): Promise<Map<string, AttendanceCountsDto>> {
    const counts = new Map<string, AttendanceCountsDto>();
    if (lessonIds.length === 0) return counts;
    const rows = await this.marks
      .createQueryBuilder('m')
      .select('m.lesson_id', 'lessonId')
      .addSelect('m.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .andWhere('m.lesson_id IN (:...lessonIds)', { lessonIds })
      .groupBy('m.lesson_id')
      .addGroupBy('m.status')
      .getRawMany<{ lessonId: string; status: AttendanceStatus; count: string }>();
    for (const row of rows) {
      const entry = counts.get(row.lessonId) ?? { present: 0, late: 0, absent: 0, excused: 0, total: 0 };
      const count = toNumber(row.count);
      entry[row.status] += count;
      entry.total += count;
      counts.set(row.lessonId, entry);
    }
    return counts;
  }

  /**
   * Where a lesson stands today.
   *
   * A lesson dated before its schedule existed is `unrecorded` rather than
   * `notTaken`: nobody could have marked it, so it is not reported as missed.
   * A lesson deliberately moved there was put there by someone, and does count.
   */
  stateOf(lesson: Occurrence, today: DateOnly): LessonState {
    if (lesson.attendanceCompletedAt) return 'taken';
    if (lesson.date > today) return 'upcoming';
    if (lesson.date === today) return 'today';
    const scheduleExistedFrom = currentDate(this.clock.timeZone, lesson.scheduleCreatedAt);
    return !lesson.moved && lesson.date < scheduleExistedFrom ? 'unrecorded' : 'notTaken';
  }

  toDto(lesson: Occurrence, counts: Map<string, AttendanceCountsDto>, today: DateOnly): CalendarLessonDto {
    return {
      sessionId: lesson.sessionId,
      scheduleId: lesson.scheduleId,
      originalDate: lesson.originalDate,
      date: lesson.date,
      color: lesson.color,
      startTime: lesson.startTime,
      endTime: lesson.endTime,
      roomId: lesson.roomId,
      roomName: lesson.roomName,
      teacherId: lesson.teacherId,
      teacherName: lesson.teacherName,
      state: this.stateOf(lesson, today),
      attendance: lesson.lessonId && lesson.attendanceCompletedAt ? (counts.get(lesson.lessonId) ?? null) : null,
      moved: lesson.moved,
      reason: lesson.reason,
    };
  }

  /** One group's month, with how far the arrows can go. Opens on this month if it has lessons. */
  async month(course: Course, requested?: string): Promise<CalendarMonthDto> {
    const today = this.clock.today();
    const { firstMonth, lastMonth } = await this.reach(course, today);

    let month = requested ?? monthKeyOf(today);
    if (!requested && firstMonth && lastMonth) {
      if (month < firstMonth) month = firstMonth;
      if (month > lastMonth) month = lastMonth;
    }

    const { lessons, movedAway } = await this.between(firstDayOfMonth(month), lastDayOfMonth(month), [course.id]);
    const counts = await this.countsFor(lessons.flatMap((l) => (l.lessonId ? [l.lessonId] : [])));
    const dtos = lessons.map((lesson) => this.toDto(lesson, counts, today));

    let came = 0;
    let marked = 0;
    for (const lesson of dtos) {
      if (!lesson.attendance) continue;
      came += lesson.attendance.present + lesson.attendance.late;
      marked += lesson.attendance.total;
    }

    return {
      month,
      today,
      firstMonth,
      lastMonth,
      lessons: dtos,
      movedAway,
      summary: {
        lessons: dtos.length,
        held: dtos.filter((l) => l.state === 'taken' || l.date < today).length,
        notTaken: dtos.filter((l) => l.state === 'notTaken').length,
        attendancePercent: marked > 0 ? Math.round((came / marked) * 100) : null,
      },
    };
  }

  /**
   * The first and last month with anything in them. A schedule with no end
   * reaches a year ahead of today, which is far enough to plan by and stops the
   * arrows walking forever.
   */
  private async reach(course: Course, today: DateOnly): Promise<{ firstMonth: string | null; lastMonth: string | null }> {
    const [schedules, rows] = await Promise.all([
      this.schedules.find({ where: { courseId: course.id } }),
      this.lessons.find({ where: { courseId: course.id }, select: { id: true, date: true } }),
    ]);
    if (schedules.length === 0) return { firstMonth: null, lastMonth: null };

    let first: DateOnly | null = null;
    let last: DateOnly | null = null;
    const widen = (date: DateOnly) => {
      if (first === null || date < first) first = date;
      if (last === null || date > last) last = date;
    };
    for (const schedule of schedules) {
      const range = effectiveRange(schedule, course);
      const end = range.to ?? firstDayOfMonth(addMonths(monthKeyOf(today), 12));
      if (end < range.from) continue;
      widen(range.from);
      widen(end);
    }
    for (const row of rows) widen(row.date);

    return {
      firstMonth: first ? monthKeyOf(first) : null,
      lastMonth: last ? monthKeyOf(last) : null,
    };
  }
}
