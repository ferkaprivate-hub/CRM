import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { In, IsNull } from 'typeorm';
import type {
  AttendanceChangeDto,
  AttendanceStatus,
  GradeChangeDto,
  LessonSessionDetailDto,
  LessonSessionDto,
  SaveAttendanceResultDto,
  SaveGradesResultDto,
  SessionStudentDto,
} from '@edu/contracts';
import { msg } from '../../common/i18n';
import { ClockService } from '../../common/services/clock.service';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import {
  AcademicYear,
  Attendance,
  Grade,
  GradingPeriod,
  Lesson,
  LessonSession,
  SchoolClass,
  StudentClassHistory,
  Teacher,
} from '../../database/entities';
import type {
  OpenLessonSessionDto,
  SaveAttendanceDto,
  SaveSessionGradesDto,
  SessionQueryDto,
  UpdateLessonSessionDto,
} from './dto/school.dto';
import { addDays, daysBetween, eachDate, isoWeekday } from './school.dates';
import { SchoolAccessService } from './school-access.service';
import { SchoolConfigService } from './school-config.service';
import { className, hhmm, lessonTypeRef, teacherName, toGradeDto } from './school.serializers';

/** A journal query covers at most this many days, so one page stays bounded. */
export const MAX_JOURNAL_DAYS = 62;

const LESSON_RELATIONS = {
  schoolClass: true,
  subject: true,
  teacher: true,
  timeSlot: true,
  lessonType: true,
} as const;

const SESSION_RELATIONS = {
  schoolClass: true,
  subject: true,
  teacher: true,
  timeSlot: true,
  lessonType: true,
  gradingPeriod: true,
} as const;

/** Someone who was in a class on a given date. */
interface Member {
  studentId: string;
  fullName: string;
  studentNumber: number;
  startDate: string;
  endDate: string | null;
}

/**
 * Lessons as they actually happen: one row per timetable entry per date, and
 * the attendance and marks that belong to it.
 *
 * Two decisions shape everything here.
 *
 * **Sessions are written on demand.** The timetable already says which dates a
 * lesson falls on, so the journal computes those dates and shows a row for
 * each; the database row appears the first time somebody opens the lesson.
 * Generating a term in advance would mean thousands of empty rows that the
 * next timetable change orphans, and a row that exists is then evidence that
 * something happened.
 *
 * **Attendance and grades finish separately.** `attendanceCompletedAt` and
 * `gradesCompletedAt` are independent stamps: the register is taken in the
 * first minute of the lesson, the marks may arrive days later, and neither
 * waits for the other. Completing is a statement, not a lock — a teacher can
 * still correct their own lesson until the grading period is locked.
 */
@Injectable()
export class LessonSessionsService {
  private readonly sessions: TenantRepository<LessonSession>;
  private readonly attendance: TenantRepository<Attendance>;
  private readonly grades: TenantRepository<Grade>;
  private readonly lessons: TenantRepository<Lesson>;
  private readonly classes: TenantRepository<SchoolClass>;
  private readonly history: TenantRepository<StudentClassHistory>;
  private readonly years: TenantRepository<AcademicYear>;
  private readonly periods: TenantRepository<GradingPeriod>;
  private readonly teachers: TenantRepository<Teacher>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly access: SchoolAccessService,
    private readonly config: SchoolConfigService,
    private readonly clock: ClockService,
  ) {
    this.sessions = repos.forEntity(LessonSession);
    this.attendance = repos.forEntity(Attendance);
    this.grades = repos.forEntity(Grade);
    this.lessons = repos.forEntity(Lesson);
    this.classes = repos.forEntity(SchoolClass);
    this.history = repos.forEntity(StudentClassHistory);
    this.years = repos.forEntity(AcademicYear);
    this.periods = repos.forEntity(GradingPeriod);
    this.teachers = repos.forEntity(Teacher);
  }

  today(): string {
    return this.clock.today();
  }

  // ── Shared lookups ────────────────────────────────────────────────────

  /**
   * Everyone who was in one of these classes at any point in the range, with
   * the dates that membership ran — enough to answer "was this student in the
   * class on that date" for every date in the range without another query.
   */
  private async membersInRange(classIds: string[], from: string, to: string): Promise<Map<string, Member[]>> {
    const byClass = new Map<string, Member[]>();
    if (classIds.length === 0) return byClass;
    const rows = await this.history
      .createQueryBuilder('h')
      .innerJoinAndSelect('h.student', 'st')
      .andWhere('h.class_id IN (:...classIds)', { classIds })
      .andWhere('h.start_date <= :to', { to })
      .andWhere('(h.end_date IS NULL OR h.end_date >= :from)', { from })
      .getMany();
    for (const h of rows) {
      const list = byClass.get(h.classId) ?? [];
      list.push({
        studentId: h.studentId,
        fullName: `${h.student.firstName} ${h.student.lastName}`.trim(),
        studentNumber: h.student.studentNumber,
        startDate: h.startDate,
        endDate: h.endDate,
      });
      byClass.set(h.classId, list);
    }
    return byClass;
  }

  private static on(members: Member[] | undefined, date: string): Member[] {
    return (members ?? [])
      .filter((m) => m.startDate <= date && (m.endDate === null || m.endDate >= date))
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }

  /** The grading period a date falls in, from the periods of its own year. */
  private static periodOn(periods: GradingPeriod[], yearId: string, date: string): GradingPeriod | null {
    return periods.find((p) => p.academicYearId === yearId && p.startDate <= date && p.endDate >= date) ?? null;
  }

  // ── The journal ───────────────────────────────────────────────────────

  /**
   * Every lesson between two dates: the ones already opened, plus the ones the
   * timetable says should happen and nobody has touched yet.
   *
   * A session whose timetable entry has since been deleted or moved still
   * appears — it is a lesson that was taught, and the plan changing afterwards
   * does not unhappen it.
   */
  async journal(q: SessionQueryDto): Promise<LessonSessionDto[]> {
    if (q.to < q.from) throw new BadRequestException(msg('school.dateRangeOrder'));
    if (daysBetween(q.from, q.to) + 1 > MAX_JOURNAL_DAYS) {
      throw new BadRequestException(msg('school.dateRangeTooWide', { days: MAX_JOURNAL_DAYS }));
    }

    // A teacher sees their own lessons whatever they ask for.
    const self = await this.access.currentTeacher();
    const rows = await this.lessonsBetween({ ...q, teacherId: self ? self.id : q.teacherId });

    const today = this.today();
    const filtered = rows.filter((r) => {
      if (q.state === 'pending') return r.date <= today && r.status !== 'cancelled' && !r.attendanceDone;
      if (q.state === 'done') return r.attendanceDone;
      return true;
    });
    return filtered.sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        (a.lessonNumber ?? 99) - (b.lessonNumber ?? 99) ||
        a.className.localeCompare(b.className),
    );
  }

  /** What the journal lists, with no limit to who is asking and in no special order. */
  async lessonsBetween(q: {
    from: string;
    to: string;
    classId?: string;
    subjectId?: string;
    teacherId?: string;
  }): Promise<LessonSessionDto[]> {
    const { teacherId } = q;
    const [lessons, saved, years, periods] = await Promise.all([
      this.lessons.find({
        where: {
          ...(q.classId ? { classId: q.classId } : {}),
          ...(q.subjectId ? { subjectId: q.subjectId } : {}),
          ...(teacherId ? { teacherId } : {}),
        },
        relations: LESSON_RELATIONS,
      }),
      this.sessions
        .createQueryBuilder('s')
        .leftJoinAndSelect('s.schoolClass', 'c')
        .leftJoinAndSelect('s.subject', 'sub')
        .leftJoinAndSelect('s.teacher', 't')
        .leftJoinAndSelect('s.timeSlot', 'ts')
        .leftJoinAndSelect('s.lessonType', 'lt')
        .leftJoinAndSelect('s.gradingPeriod', 'gp')
        .andWhere('s.date BETWEEN :from AND :to', { from: q.from, to: q.to })
        .andWhere(q.classId ? 's.class_id = :classId' : '1=1', { classId: q.classId })
        .andWhere(q.subjectId ? 's.subject_id = :subjectId' : '1=1', { subjectId: q.subjectId })
        .andWhere(teacherId ? 's.teacher_id = :teacherId' : '1=1', { teacherId })
        .getMany(),
      this.years.find(),
      this.periods.find({ order: { sequence: 'ASC' } }),
    ]);

    const yearById = new Map(years.map((y) => [y.id, y]));
    const savedByKey = new Map(saved.map((s) => [`${s.lessonId ?? s.id}|${s.date}`, s]));
    const counts = await this.countsFor(saved.map((s) => s.id));

    const classIds = [...new Set([...lessons.map((l) => l.classId), ...saved.map((s) => s.classId)])];
    const members = await this.membersInRange(classIds, q.from, q.to);

    const rows: LessonSessionDto[] = [];
    const today = this.today();

    for (const date of eachDate(q.from, q.to)) {
      const weekday = isoWeekday(date);
      for (const lesson of lessons) {
        if (lesson.dayOfWeek !== weekday) continue;
        const year = yearById.get(lesson.academicYearId);
        if (!year || year.startDate > date || year.endDate < date) continue;
        const existing = savedByKey.get(`${lesson.id}|${date}`);
        rows.push(
          existing
            ? this.toDto(existing, counts, members, today)
            : this.plannedDto(lesson, date, year, LessonSessionsService.periodOn(periods, year.id, date), members, today),
        );
      }
    }

    // Anything recorded that the timetable no longer explains.
    for (const s of saved) {
      const key = `${s.lessonId ?? s.id}|${s.date}`;
      const planned = s.lessonId ? lessons.some((l) => l.id === s.lessonId && l.dayOfWeek === isoWeekday(s.date)) : false;
      if (!planned && savedByKey.get(key) === s && !rows.some((r) => r.id === s.id)) {
        rows.push(this.toDto(s, counts, members, today));
      }
    }
    return rows;
  }

  /** Attendance tallies and mark counts for a set of sessions, in two queries. */
  private async countsFor(
    ids: string[],
  ): Promise<Map<string, { present: number; absent: number; late: number; excused: number; grades: number }>> {
    const out = new Map<string, { present: number; absent: number; late: number; excused: number; grades: number }>();
    if (ids.length === 0) return out;
    const blank = () => ({ present: 0, absent: 0, late: 0, excused: 0, grades: 0 });

    const attendance = await this.attendance
      .createQueryBuilder('a')
      .select('a.lesson_session_id', 'sessionId')
      .addSelect('a.status', 'status')
      .addSelect('count(*)', 'n')
      .andWhere('a.lesson_session_id IN (:...ids)', { ids })
      .groupBy('a.lesson_session_id')
      .addGroupBy('a.status')
      .getRawMany<{ sessionId: string; status: AttendanceStatus; n: string }>();
    for (const row of attendance) {
      const entry = out.get(row.sessionId) ?? blank();
      entry[row.status] = Number(row.n);
      out.set(row.sessionId, entry);
    }

    const marks = await this.grades
      .createQueryBuilder('g')
      .select('g.lesson_session_id', 'sessionId')
      .addSelect('count(*)', 'n')
      .andWhere('g.lesson_session_id IN (:...ids)', { ids })
      .andWhere('g.voided_at IS NULL')
      .groupBy('g.lesson_session_id')
      .getRawMany<{ sessionId: string; n: string }>();
    for (const row of marks) {
      const entry = out.get(row.sessionId) ?? blank();
      entry.grades = Number(row.n);
      out.set(row.sessionId, entry);
    }
    return out;
  }

  /** A lesson the timetable promises, which nobody has opened yet. */
  private plannedDto(
    lesson: Lesson,
    date: string,
    year: AcademicYear,
    period: GradingPeriod | null,
    members: Map<string, Member[]>,
    today: string,
  ): LessonSessionDto {
    return {
      id: null,
      lessonId: lesson.id,
      date,
      academicYearId: year.id,
      gradingPeriodId: period?.id ?? null,
      gradingPeriodName: period?.name ?? null,
      classId: lesson.classId,
      className: lesson.schoolClass ? className(lesson.schoolClass) : '',
      subjectId: lesson.subjectId,
      subjectName: lesson.subject?.name ?? '',
      teacherId: lesson.teacherId,
      teacherName: teacherName(lesson.teacher),
      timeSlotId: lesson.timeSlotId,
      lessonNumber: lesson.timeSlot?.lessonNumber ?? null,
      startTime: lesson.timeSlot ? hhmm(lesson.timeSlot.startTime) : null,
      endTime: lesson.timeSlot ? hhmm(lesson.timeSlot.endTime) : null,
      dayOfWeek: lesson.dayOfWeek,
      room: lesson.room,
      topic: null,
      homework: null,
      status: date > today ? 'scheduled' : 'held',
      attendanceDone: false,
      gradesDone: false,
      studentCount: LessonSessionsService.on(members.get(lesson.classId), date).length,
      presentCount: 0,
      absentCount: 0,
      lateCount: 0,
      excusedCount: 0,
      gradeCount: 0,
      canEdit: date <= today && year.status !== 'closed' && !(period?.locked ?? false),
      ...lessonTypeRef(lesson.lessonTypeId, lesson.lessonType),
    };
  }

  private toDto(
    s: LessonSession,
    counts: Map<string, { present: number; absent: number; late: number; excused: number; grades: number }>,
    members: Map<string, Member[]>,
    today: string,
    year?: AcademicYear,
  ): LessonSessionDto {
    const c = counts.get(s.id) ?? { present: 0, absent: 0, late: 0, excused: 0, grades: 0 };
    return {
      id: s.id,
      lessonId: s.lessonId,
      date: s.date,
      academicYearId: s.academicYearId,
      gradingPeriodId: s.gradingPeriodId,
      gradingPeriodName: s.gradingPeriod?.name ?? null,
      classId: s.classId,
      className: s.schoolClass ? className(s.schoolClass) : '',
      subjectId: s.subjectId,
      subjectName: s.subject?.name ?? '',
      teacherId: s.teacherId,
      teacherName: teacherName(s.teacher),
      timeSlotId: s.timeSlotId,
      lessonNumber: s.timeSlot?.lessonNumber ?? null,
      startTime: s.timeSlot ? hhmm(s.timeSlot.startTime) : null,
      endTime: s.timeSlot ? hhmm(s.timeSlot.endTime) : null,
      dayOfWeek: s.dayOfWeek,
      room: s.room,
      topic: s.topic,
      homework: s.homework,
      status: s.status,
      attendanceDone: s.attendanceCompletedAt !== null,
      gradesDone: s.gradesCompletedAt !== null,
      studentCount: LessonSessionsService.on(members.get(s.classId), s.date).length,
      presentCount: c.present,
      absentCount: c.absent,
      lateCount: c.late,
      excusedCount: c.excused,
      gradeCount: c.grades,
      canEdit:
        s.date <= today &&
        s.status !== 'cancelled' &&
        (year ? year.status !== 'closed' : true) &&
        !(s.gradingPeriod?.locked ?? false),
      ...lessonTypeRef(s.lessonTypeId, s.lessonType),
    };
  }

  // ── Opening a lesson ──────────────────────────────────────────────────

  /**
   * The lesson for this timetable entry on this date, created if it is the
   * first time anyone has opened it.
   */
  async open(dto: OpenLessonSessionDto): Promise<LessonSessionDetailDto> {
    const lesson = await this.lessons.findOne({ where: { id: dto.lessonId }, relations: LESSON_RELATIONS });
    if (!lesson) throw new NotFoundException(msg('notFound.lesson'));
    await this.access.assertCanTeach(lesson.classId, lesson.subjectId);

    if (isoWeekday(dto.date) !== lesson.dayOfWeek) throw new BadRequestException(msg('school.sessionDateWrongDay'));
    const year = await this.access.requireYear(lesson.academicYearId);
    if (dto.date < year.startDate || dto.date > year.endDate) {
      throw new BadRequestException(msg('school.sessionDateOutsideYear'));
    }
    if (dto.date > this.today()) throw new BadRequestException(msg('school.sessionFuture'));

    const existing = await this.sessions.findOne({ where: { lessonId: lesson.id, date: dto.date } });
    if (existing) return this.detail(existing.id);

    const periods = await this.periods.find({ where: { academicYearId: year.id } });
    const period = LessonSessionsService.periodOn(periods, year.id, dto.date);
    const saved = await this.sessions.save(
      this.sessions.create({
        lessonId: lesson.id,
        date: dto.date,
        dayOfWeek: lesson.dayOfWeek,
        academicYearId: year.id,
        gradingPeriodId: period?.id ?? null,
        classId: lesson.classId,
        subjectId: lesson.subjectId,
        teacherId: lesson.teacherId,
        timeSlotId: lesson.timeSlotId,
        lessonTypeId: lesson.lessonTypeId ?? (await this.config.defaultLessonTypeId()),
        room: lesson.room,
        status: 'held',
      }),
    );
    return this.detail(saved.id);
  }

  async requireSession(id: string): Promise<LessonSession> {
    const s = await this.sessions.findOne({ where: { id }, relations: SESSION_RELATIONS });
    if (!s) throw new NotFoundException(msg('notFound.lessonSession'));
    return s;
  }

  /** The open lesson: its roster, the register and the marks given in it. */
  async detail(id: string): Promise<LessonSessionDetailDto> {
    const session = await this.requireSession(id);
    await this.access.assertCanTeach(session.classId, session.subjectId);
    const year = await this.access.requireYear(session.academicYearId);

    const [members, attendance, marks, counts] = await Promise.all([
      this.membersInRange([session.classId], session.date, session.date),
      this.attendance.find({ where: { lessonSessionId: session.id } }),
      this.grades.find({
        where: { lessonSessionId: session.id, voidedAt: IsNull() },
        relations: { teacher: true, lessonType: true },
        order: { createdAt: 'ASC' },
      }),
      this.countsFor([session.id]),
    ]);

    const recorders = await this.namesFor([...new Set(attendance.map((a) => a.recordedById))]);
    const students: SessionStudentDto[] = LessonSessionsService.on(members.get(session.classId), session.date).map(
      (m) => {
        const row = attendance.find((a) => a.studentId === m.studentId);
        return {
          studentId: m.studentId,
          fullName: m.fullName,
          studentNumber: m.studentNumber,
          attendance: row
            ? {
                status: row.status,
                reason: row.reason,
                recordedByName: recorders.get(row.recordedById) ?? null,
                updatedAt: row.updatedAt.toISOString(),
              }
            : null,
          grades: marks
            .filter((g) => g.studentId === m.studentId)
            .map((g) => toGradeDto(g, teacherName(g.teacher))),
        };
      },
    );

    return {
      ...this.toDto(session, counts, members, this.today(), year),
      id: session.id,
      notes: session.notes,
      students,
    };
  }

  /** Who took the register, for the "recorded by" line on each row. */
  private async namesFor(userIds: string[]): Promise<Map<string, string>> {
    if (userIds.length === 0) return new Map();
    const teachers = await this.teachers.find({ where: { userId: In(userIds) } });
    return new Map(
      teachers.flatMap((t) => (t.userId ? [[t.userId, `${t.firstName} ${t.lastName}`.trim()]] : [])),
    );
  }

  // ── Editing ───────────────────────────────────────────────────────────

  /**
   * The lesson must be open to changes: its year open, its period unlocked,
   * and the date already reached. A teacher may only touch their own.
   */
  private async assertEditable(session: LessonSession): Promise<void> {
    await this.access.assertCanTeach(session.classId, session.subjectId);
    const year = await this.access.requireYear(session.academicYearId);
    await this.access.assertYearOpen(year);
    if (session.gradingPeriod) this.access.assertPeriodOpen(session.gradingPeriod);
    if (session.date > this.today()) throw new BadRequestException(msg('school.sessionFuture'));
  }

  async update(id: string, dto: UpdateLessonSessionDto): Promise<LessonSessionDetailDto> {
    const session = await this.requireSession(id);
    await this.assertEditable(session);
    if (dto.lessonTypeId) await this.config.requireLessonType(dto.lessonTypeId);
    await this.sessions.update(id, {
      ...(dto.topic !== undefined ? { topic: dto.topic?.trim() || null } : {}),
      ...(dto.homework !== undefined ? { homework: dto.homework?.trim() || null } : {}),
      ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
      ...(dto.room !== undefined ? { room: dto.room?.trim() || null } : {}),
      ...(dto.lessonTypeId !== undefined ? { lessonTypeId: dto.lessonTypeId } : {}),
      ...(dto.status !== undefined ? { status: dto.status } : {}),
    } as Partial<LessonSession>);
    return this.detail(id);
  }

  /**
   * The register. Every entry is checked against the class roll for that date,
   * so a student who joined in March cannot be marked absent in February.
   */
  async saveAttendance(id: string, dto: SaveAttendanceDto): Promise<SaveAttendanceResultDto> {
    const session = await this.requireSession(id);
    await this.assertEditable(session);
    if (session.status === 'cancelled') throw new BadRequestException(msg('school.sessionCancelled'));

    const members = LessonSessionsService.on(
      (await this.membersInRange([session.classId], session.date, session.date)).get(session.classId),
      session.date,
    );
    const roll = new Set(members.map((m) => m.studentId));
    for (const entry of dto.entries) {
      if (!roll.has(entry.studentId)) throw new BadRequestException(msg('school.attendanceStudentNotInClass'));
    }

    const actor = this.access.actor();
    const existing = await this.attendance.find({ where: { lessonSessionId: session.id } });
    const changes: AttendanceChangeDto[] = [];
    for (const entry of dto.entries) {
      const row = existing.find((a) => a.studentId === entry.studentId);
      const reason = entry.reason?.trim() || null;
      if (!row || row.status !== entry.status) {
        changes.push({
          studentId: entry.studentId,
          fullName: members.find((m) => m.studentId === entry.studentId)?.fullName ?? '',
          from: row?.status ?? null,
          to: entry.status,
        });
      }
      if (row) {
        await this.attendance.update(row.id, {
          status: entry.status,
          reason,
          recordedByType: actor.type,
          recordedById: actor.id,
        } as Partial<Attendance>);
      } else {
        await this.attendance.save(
          this.attendance.create({
            lessonSessionId: session.id,
            studentId: entry.studentId,
            status: entry.status,
            reason,
            recordedByType: actor.type,
            recordedById: actor.id,
          }),
        );
      }
    }

    if (dto.complete !== undefined) {
      await this.sessions.update(session.id, {
        attendanceCompletedAt: dto.complete ? new Date() : null,
        attendanceCompletedByType: dto.complete ? actor.type : null,
        attendanceCompletedById: dto.complete ? actor.id : null,
      } as Partial<LessonSession>);
    }
    return { session: await this.detail(session.id), changes, completed: dto.complete ?? null };
  }

  /**
   * One mark per student for this lesson, of the lesson's own type. A null
   * value voids the mark rather than deleting it; anything else is created or
   * corrected in place. Extra marks of other types are still entered from the
   * class journal, which is why this does not touch marks without a session.
   */
  async saveGrades(id: string, dto: SaveSessionGradesDto): Promise<SaveGradesResultDto> {
    const session = await this.requireSession(id);
    await this.assertEditable(session);
    if (session.status === 'cancelled') throw new BadRequestException(msg('school.sessionCancelled'));
    if (!session.gradingPeriodId) throw new BadRequestException(msg('school.sessionDateOutsideYear'));

    const members = LessonSessionsService.on(
      (await this.membersInRange([session.classId], session.date, session.date)).get(session.classId),
      session.date,
    );
    const roll = new Set(members.map((m) => m.studentId));
    for (const entry of dto.entries) {
      if (!roll.has(entry.studentId)) throw new BadRequestException(msg('school.studentNotInClassOnDate'));
    }

    const actor = this.access.actor();
    const existing = await this.grades.find({ where: { lessonSessionId: session.id, voidedAt: IsNull() } });
    const changes: GradeChangeDto[] = [];
    for (const entry of dto.entries) {
      const row = existing.find((g) => g.studentId === entry.studentId);
      if ((row?.value ?? null) !== entry.value) {
        changes.push({
          studentId: entry.studentId,
          fullName: members.find((m) => m.studentId === entry.studentId)?.fullName ?? '',
          from: row?.value ?? null,
          to: entry.value,
        });
      }
      if (entry.value === null) {
        if (row) await this.grades.update(row.id, { voidedAt: new Date() } as Partial<Grade>);
        continue;
      }
      const comment = entry.comment?.trim() || null;
      if (row) {
        await this.grades.update(row.id, {
          value: entry.value,
          comment,
          lessonTypeId: session.lessonTypeId,
        } as Partial<Grade>);
      } else {
        await this.grades.save(
          this.grades.create({
            studentId: entry.studentId,
            subjectId: session.subjectId,
            classId: session.classId,
            academicYearId: session.academicYearId,
            gradingPeriodId: session.gradingPeriodId,
            lessonSessionId: session.id,
            lessonTypeId: session.lessonTypeId,
            teacherId: session.teacherId,
            value: entry.value,
            gradeDate: session.date,
            comment,
            enteredByType: actor.type,
            enteredById: actor.id,
          }),
        );
      }
    }

    if (dto.complete !== undefined) {
      await this.sessions.update(session.id, {
        gradesCompletedAt: dto.complete ? new Date() : null,
        gradesCompletedByType: dto.complete ? actor.type : null,
        gradesCompletedById: dto.complete ? actor.id : null,
      } as Partial<LessonSession>);
    }
    return { session: await this.detail(session.id), changes, completed: dto.complete ?? null };
  }

  /** Marks the whole class present in one move, for the common case. */
  async markAllPresent(id: string): Promise<SaveAttendanceResultDto> {
    const session = await this.requireSession(id);
    await this.assertEditable(session);
    const members = LessonSessionsService.on(
      (await this.membersInRange([session.classId], session.date, session.date)).get(session.classId),
      session.date,
    );
    const existing = await this.attendance.find({ where: { lessonSessionId: session.id } });
    // Only the students with no line yet — an absence already recorded is a
    // decision somebody made, and a convenience button must not undo it.
    const entries = members
      .filter((m) => !existing.some((a) => a.studentId === m.studentId))
      .map((m) => ({ studentId: m.studentId, status: 'present' as AttendanceStatus }));
    if (entries.length === 0) return { session: await this.detail(session.id), changes: [], completed: null };
    return this.saveAttendance(session.id, { entries });
  }

  // ── Today ─────────────────────────────────────────────────────────────

  /** One day of the journal — what the teacher's home page and monitoring show. */
  async day(date: string, filters: Omit<SessionQueryDto, 'from' | 'to'> = {}): Promise<LessonSessionDto[]> {
    return this.journal({ ...filters, from: date, to: date });
  }

  /** The signed-in teacher's own lessons for a date. */
  async myDay(date: string): Promise<LessonSessionDto[]> {
    const teacher = await this.access.currentTeacher();
    if (!teacher) throw new ForbiddenException(msg('school.noTeacherProfile'));
    return this.day(date);
  }

  /** The week a date sits in, used by the journal's default view. */
  async week(date: string, filters: Omit<SessionQueryDto, 'from' | 'to'> = {}): Promise<LessonSessionDto[]> {
    return this.journal({ ...filters, from: date, to: addDays(date, 6) });
  }
}
