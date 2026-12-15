import { Injectable } from '@nestjs/common';
import { Between, In, IsNull, LessThanOrEqual, Not } from 'typeorm';
import { firstDayOfMonth, lastDayOfMonth } from '@edu/core';
import { isLanguage, type AttendanceStatus, type DateOnly, type Language, type MonthKey } from '@edu/contracts';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import {
  AttendanceCheck,
  AttendanceNotice,
  type AttendanceNoticeKind,
  Course,
  CourseAttendance,
  CourseLesson,
  DebtorsBotLink,
  Enrollment,
  Teacher,
  TeacherBotLink,
  User,
} from '../../database/entities';
import { PaymentStopsReader } from '../payment-stops/payment-stops.reader';
import { closesWithDay } from '../schedules/attendance-close';
import { LessonCalendarService, type Occurrence } from '../schedules/lesson-calendar.service';
import { hhmm } from '../schedules/lesson-dates';
import { ScheduleClashService } from '../schedules/schedule-clash.service';

/** One of a day's lessons that somebody has to mark. */
export interface DayLesson {
  courseId: string;
  courseName: string;
  sessionId: string;
  originalDate: DateOnly;
  date: DateOnly;
  startTime: string;
  endTime: string;
  /** Whoever teaches it: the lesson's own teacher, a substitute included. */
  teacherId: string | null;
  teacherName: string | null;
  taken: boolean;
}

/** Where a person's attendance messages go. */
export interface Recipient {
  /** Their EduWay account, for the bell; null when they have none. */
  userId: string | null;
  /** Their private chat with the attendance bot: linked, and that bot started, or it could not write to them. */
  chatId: string | null;
  language: Language;
}

/** A day's close, as the director's list and the parents' tables read it. */
export interface ClosedLesson {
  courseId: string;
  courseName: string;
  sessionId: string;
  originalDate: DateOnly;
  startTime: string;
  endTime: string;
  teacherName: string | null;
  onTime: boolean;
}

/** One group's day for the parents' table. */
export interface GroupDay {
  courseId: string;
  courseName: string;
  chatId: string;
  language: Language;
  lessons: { startTime: string; endTime: string }[];
  students: { name: string; marks: (AttendanceStatus | null)[] }[];
}

export interface MonthReport {
  teachers: { name: string; skipped: number; total: number }[];
  skipped: { date: DateOnly; courseName: string; startTime: string; endTime: string; teacherName: string; filledLater: boolean }[];
}

const personName = (p: { firstName: string; lastName: string } | null | undefined): string | null =>
  p ? `${p.firstName} ${p.lastName}`.trim() : null;

const languageOf = (...candidates: (string | null | undefined)[]): Language =>
  candidates.find((c): c is Language => isLanguage(c)) ?? 'uz';

/** The chat a bot may write to: none for an account that linked through another bot and has not started this one. */
const chatWith = (link: { chatId: string | null; botIds: string[] } | null | undefined, botId: string | null): string | null =>
  link && botId !== null && link.botIds.includes(botId) ? link.chatId : null;

/**
 * A course centre's attendance day, as one organization sees it (the owner's
 * decisions of 2026-12-12). Everything here runs as that organization, under
 * RLS — from a request, or from the sweep through `TenantJobRunner` — and
 * nothing here talks to Telegram: the sweep sends between transactions.
 *
 * The lessons are `LessonCalendarService`'s, so a moved lesson counts on its
 * new day and a substitute's lesson is theirs. A lesson with nobody in the
 * group that day, or only students stopped for an unpaid fee, is left out:
 * there is no register to take.
 */
@Injectable()
export class AttendanceDayService {
  private readonly notices: TenantRepository<AttendanceNotice>;
  private readonly checks: TenantRepository<AttendanceCheck>;
  private readonly enrollments: TenantRepository<Enrollment>;
  private readonly courses: TenantRepository<Course>;
  private readonly lessons: TenantRepository<CourseLesson>;
  private readonly marks: TenantRepository<CourseAttendance>;
  private readonly teachers: TenantRepository<Teacher>;
  private readonly users: TenantRepository<User>;
  private readonly teacherLinks: TenantRepository<TeacherBotLink>;
  private readonly directorLinks: TenantRepository<DebtorsBotLink>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly calendar: LessonCalendarService,
    private readonly clash: ScheduleClashService,
    private readonly stops: PaymentStopsReader,
  ) {
    this.notices = repos.forEntity(AttendanceNotice);
    this.checks = repos.forEntity(AttendanceCheck);
    this.enrollments = repos.forEntity(Enrollment);
    this.courses = repos.forEntity(Course);
    this.lessons = repos.forEntity(CourseLesson);
    this.marks = repos.forEntity(CourseAttendance);
    this.teachers = repos.forEntity(Teacher);
    this.users = repos.forEntity(User);
    this.teacherLinks = repos.forEntity(TeacherBotLink);
    this.directorLinks = repos.forEntity(DebtorsBotLink);
  }

  // ── The day's lessons ─────────────────────────────────────────────────

  /** Every lesson on a date with a register to take: someone in the group and not stopped that day, or already marked. */
  async lessonsOn(date: DateOnly): Promise<DayLesson[]> {
    const { lessons } = await this.calendar.between(date, date);
    if (lessons.length === 0) return [];
    const courseIds = [...new Set(lessons.map((l) => l.courseId))];
    const enrolled = await this.enrollments.find({
      where: { courseId: In(courseIds), enrollmentDate: LessThanOrEqual(date) },
      select: { id: true, courseId: true, endedOn: true },
    });
    const stopped = await this.stops.stoppedOn(date, courseIds);
    const withStudents = new Set(
      enrolled.filter((e) => (e.endedOn === null || e.endedOn >= date) && !stopped.has(e.id)).map((e) => e.courseId),
    );
    return lessons
      .filter((l: Occurrence) => l.attendanceCompletedAt !== null || withStudents.has(l.courseId))
      .map((l) => ({
        courseId: l.courseId,
        courseName: l.courseName,
        sessionId: l.sessionId,
        originalDate: l.originalDate,
        date: l.date,
        startTime: l.startTime,
        endTime: l.endTime,
        teacherId: l.teacherId,
        teacherName: l.teacherName,
        taken: l.attendanceCompletedAt !== null,
      }));
  }

  // ── What has been done ────────────────────────────────────────────────

  async doneOn(date: DateOnly): Promise<Set<string>> {
    const rows = await this.notices.find({ where: { date }, select: { id: true, key: true } });
    return new Set(rows.map((r) => r.key));
  }

  /** Record that something was done. False when it already had been (a race lost to the unique key). */
  async stamp(kind: AttendanceNoticeKind, date: DateOnly, key: string): Promise<boolean> {
    if (await this.notices.exists({ key })) return false;
    await this.notices.save({ kind, date, key });
    return true;
  }

  // ── Who hears about it ────────────────────────────────────────────────

  /**
   * Where each teacher's reminders go: the bell of their account, and the
   * attendance bot (`botId`, its Telegram id; null while there is none) if they
   * linked Telegram and started that bot. A teacher who has left, or whose
   * account is switched off, gets nothing.
   */
  async teacherRecipients(teacherIds: string[], botId: string | null): Promise<Map<string, Recipient>> {
    const out = new Map<string, Recipient>();
    if (teacherIds.length === 0) return out;
    const teachers = await this.teachers.find({ where: { id: In(teacherIds), status: 'active' } });
    const userIds = teachers.flatMap((t) => (t.userId ? [t.userId] : []));
    const [users, links] = await Promise.all([
      userIds.length ? this.users.find({ where: { id: In(userIds), status: 'active' } }) : [],
      userIds.length ? this.teacherLinks.find({ where: { userId: In(userIds), chatId: Not(IsNull()) } }) : [],
    ]);
    const userOf = new Map(users.map((u) => [u.id, u]));
    const linkOf = new Map(links.map((l) => [l.userId, l]));
    for (const teacher of teachers) {
      const user = teacher.userId ? userOf.get(teacher.userId) : undefined;
      if (!user) continue;
      const link = linkOf.get(user.id);
      // A teacher's link only ever reaches a teacher account.
      const chatId = user.role === 'teacher' ? chatWith(link, botId) : null;
      out.set(teacher.id, { userId: user.id, chatId, language: languageOf(user.language, link?.telegramLanguage) });
    }
    return out;
  }

  /** The centre's director: their bell, and the attendance bot if their linked Telegram started it. */
  async director(botId: string | null): Promise<Recipient | null> {
    const user = await this.users.findOne({ where: { isDirector: true, status: 'active' } });
    if (!user) return null;
    const link = await this.directorLinks.findOne({ where: { userId: user.id, chatId: Not(IsNull()) } });
    return { userId: user.id, chatId: chatWith(link, botId), language: languageOf(user.language) };
  }

  // ── 21:00 ─────────────────────────────────────────────────────────────

  /**
   * Close a day: record every lesson that closes at 21:00 as taken on time or
   * skipped, once (`close:<date>`). Under the same lock as a register being
   * saved, so a register saved at 20:59 is either counted or refused. True
   * when this call did it.
   */
  async close(date: DateOnly): Promise<boolean> {
    await this.clash.lock();
    if (await this.notices.exists({ key: `close:${date}` })) return false;
    const lessons = (await this.lessonsOn(date)).filter((l) => closesWithDay(l.startTime));
    const known = new Set(
      (await this.checks.find({ where: { date }, select: { id: true, sessionId: true, originalDate: true } })).map(
        (c) => `${c.sessionId}|${c.originalDate}`,
      ),
    );
    const rows = lessons
      .filter((l) => !known.has(`${l.sessionId}|${l.originalDate}`))
      .map((l) => ({
        courseId: l.courseId,
        sessionId: l.sessionId,
        originalDate: l.originalDate,
        date: l.date,
        startTime: l.startTime,
        endTime: l.endTime,
        teacherId: l.teacherId,
        teacherName: l.teacherName,
        onTime: l.taken,
      }));
    if (rows.length) await this.checks.save(rows);
    await this.notices.save({ kind: 'close', date, key: `close:${date}` });
    return true;
  }

  /** The day as its close recorded it. */
  async closedOn(date: DateOnly): Promise<ClosedLesson[]> {
    const rows = await this.checks.find({ where: { date }, relations: { course: true, teacher: true } });
    return rows
      .map((c) => ({
        courseId: c.courseId,
        courseName: c.course?.name ?? '',
        sessionId: c.sessionId,
        originalDate: c.originalDate,
        startTime: hhmm(c.startTime),
        endTime: hhmm(c.endTime),
        teacherName: personName(c.teacher) ?? c.teacherName,
        onTime: c.onTime,
      }))
      .sort((a, b) => a.startTime.localeCompare(b.startTime) || a.courseName.localeCompare(b.courseName));
  }

  /**
   * The groups whose parents get today's table: a parents' chat, and every one
   * of the day's lessons taken by 21:00 (the owner's decision: one skipped
   * lesson and the group's parents get nothing). Marks are read as they are
   * now, so a correction made after 21:00 is in the table.
   */
  async parentsTables(date: DateOnly, closed: ClosedLesson[], done: Set<string>): Promise<GroupDay[]> {
    const byCourse = new Map<string, ClosedLesson[]>();
    for (const lesson of closed) byCourse.set(lesson.courseId, [...(byCourse.get(lesson.courseId) ?? []), lesson]);
    const ready = [...byCourse.entries()]
      .filter(([courseId, lessons]) => lessons.every((l) => l.onTime) && !done.has(`parents:${courseId}:${date}`))
      .map(([courseId]) => courseId);
    if (ready.length === 0) return [];
    const courses = await this.courses.find({ where: { id: In(ready), parentsChatId: Not(IsNull()) } });
    const out: GroupDay[] = [];
    for (const course of courses) {
      const lessons = (byCourse.get(course.id) ?? []).sort((a, b) => a.startTime.localeCompare(b.startTime));
      const rows = await this.lessons.find({
        where: lessons.map((l) => ({ sessionId: l.sessionId, originalDate: l.originalDate })),
        select: { id: true, sessionId: true, originalDate: true },
      });
      const rowOf = new Map(rows.map((r) => [`${r.sessionId}|${r.originalDate}`, r.id]));
      const lessonIds = lessons.map((l) => rowOf.get(`${l.sessionId}|${l.originalDate}`) ?? null);
      const ids = lessonIds.filter((id): id is string => id !== null);
      const marks = ids.length ? await this.marks.find({ where: { lessonId: In(ids) }, relations: { student: true } }) : [];
      const students = new Map<string, { name: string; marks: (AttendanceStatus | null)[] }>();
      for (const mark of marks) {
        const index = lessonIds.indexOf(mark.lessonId);
        const entry = students.get(mark.studentId) ?? {
          name: `${mark.student.firstName} ${mark.student.lastName}`.trim(),
          marks: lessons.map(() => null),
        };
        entry.marks[index] = mark.status;
        students.set(mark.studentId, entry);
      }
      out.push({
        courseId: course.id,
        courseName: course.name,
        chatId: course.parentsChatId as string,
        language: languageOf(course.reportLanguage),
        lessons: lessons.map((l) => ({ startTime: l.startTime, endTime: l.endTime })),
        students: [...students.values()].sort((a, b) => a.name.localeCompare(b.name)),
      });
    }
    return out;
  }

  // ── The director's monthly report ─────────────────────────────────────

  /** Skipped out of closed lessons, per teacher, and the skipped ones, from the day closes. */
  async month(month: MonthKey, noTeacher: string): Promise<MonthReport> {
    const rows = await this.checks.find({
      where: { date: Between(firstDayOfMonth(month), lastDayOfMonth(month)) },
      relations: { course: true, teacher: true },
    });
    const byTeacher = new Map<string, { name: string; skipped: number; total: number }>();
    const skipped: MonthReport['skipped'] = [];
    for (const row of rows) {
      const name = personName(row.teacher) ?? row.teacherName ?? noTeacher;
      const key = row.teacherId ?? `name:${name}`;
      const entry = byTeacher.get(key) ?? { name, skipped: 0, total: 0 };
      entry.total++;
      if (!row.onTime) {
        entry.skipped++;
        skipped.push({
          date: row.date,
          courseName: row.course?.name ?? '',
          startTime: hhmm(row.startTime),
          endTime: hhmm(row.endTime),
          teacherName: name,
          filledLater: row.filledAt !== null,
        });
      }
      byTeacher.set(key, entry);
    }
    return {
      teachers: [...byTeacher.values()].sort((a, b) => b.skipped - a.skipped || a.name.localeCompare(b.name)),
      skipped: skipped.sort(
        (a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime) || a.courseName.localeCompare(b.courseName),
      ),
    };
  }
}
