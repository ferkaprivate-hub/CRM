import { Injectable, NotFoundException } from '@nestjs/common';
import { Between, In, IsNull } from 'typeorm';
import {
  can,
  type ClassNowDto,
  type GroupNowDto,
  type GroupWeekDto,
  type LessonSessionDto,
  type SchoolWeekDto,
  type StudentWeekDto,
  type WeekLessonDto,
  type WeekMarkDto,
} from '@edu/contracts';
import { currentTime } from '@edu/core';
import { msg } from '../../common/i18n';
import { ClockService } from '../../common/services/clock.service';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import {
  Course,
  Grade,
  GradingPeriod,
  AcademicYear,
  SchoolClass,
  Student,
  StudentClassHistory,
  Subject,
} from '../../database/entities';
import type { AuthenticatedPrincipal } from '../auth/jwt.types';
import { LessonSessionsService } from './lesson-sessions.service';
import { addDays, eachDate, isoWeekday, weekOf } from './school.dates';
import { SchoolAccessService } from './school-access.service';
import { SchoolConfigService } from './school-config.service';
import { className, lessonTypeRef, teacherName } from './school.serializers';

const clamp = (date: string, min: string, max: string): string => (date < min ? min : date > max ? max : date);

/**
 * How far ahead "next" looks: past a weekend and a short holiday, not across the
 * summer, where "no lessons soon" is the true answer.
 */
const NEXT_LESSON_DAYS = 21;

function toLesson(row: LessonSessionDto, canOpen: boolean): WeekLessonDto {
  return {
    sessionId: row.id,
    lessonId: row.lessonId,
    date: row.date,
    classId: row.classId,
    className: row.className,
    subjectId: row.subjectId,
    subjectName: row.subjectName,
    teacherName: row.teacherName,
    timeSlotId: row.timeSlotId,
    lessonNumber: row.lessonNumber,
    startTime: row.startTime,
    endTime: row.endTime,
    room: row.room,
    topic: row.topic,
    status: row.status,
    lessonTypeId: row.lessonTypeId,
    lessonTypeCode: row.lessonTypeCode,
    lessonTypeName: row.lessonTypeName,
    canOpen,
    marks: [],
  };
}

/**
 * One dated week of lessons, for a group's page and a student's.
 *
 * The lessons come from the journal's own `lessonsBetween`, so a lesson moved,
 * cancelled or taught under an older timetable shows the same here as there. It
 * is asked without the journal's limit to a teacher's own lessons: seeing what a
 * class has is not the same as being let into the lesson, which `canOpen` decides.
 */
@Injectable()
export class SchoolWeekService {
  private readonly courses: TenantRepository<Course>;
  private readonly classes: TenantRepository<SchoolClass>;
  private readonly students: TenantRepository<Student>;
  private readonly history: TenantRepository<StudentClassHistory>;
  private readonly years: TenantRepository<AcademicYear>;
  private readonly periods: TenantRepository<GradingPeriod>;
  private readonly grades: TenantRepository<Grade>;
  private readonly subjects: TenantRepository<Subject>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly sessions: LessonSessionsService,
    private readonly config: SchoolConfigService,
    private readonly access: SchoolAccessService,
    private readonly clock: ClockService,
  ) {
    this.courses = repos.forEntity(Course);
    this.classes = repos.forEntity(SchoolClass);
    this.students = repos.forEntity(Student);
    this.history = repos.forEntity(StudentClassHistory);
    this.years = repos.forEntity(AcademicYear);
    this.periods = repos.forEntity(GradingPeriod);
    this.grades = repos.forEntity(Grade);
    this.subjects = repos.forEntity(Subject);
  }

  // ── A group ───────────────────────────────────────────────────────────

  async forGroup(
    courseId: string,
    query: { date?: string; classId?: string },
    who: AuthenticatedPrincipal,
  ): Promise<GroupWeekDto> {
    if (!(await this.courses.findOneById(courseId))) throw new NotFoundException(msg('notFound.group'));

    const today = this.clock.today();
    const wanted = query.date ?? today;
    const linked = await this.classes.find({
      where: { courseId },
      relations: { academicYear: true },
      order: { gradeLevel: 'ASC', section: 'ASC' },
    });
    const shown = SchoolWeekService.classesOn(linked, wanted);
    const classes = shown.map((c) => ({ id: c.id, name: className(c) }));
    const selected = shown.find((c) => c.id === query.classId) ?? shown[0] ?? null;
    if (!selected) return { ...(await this.build(weekOf(wanted), today, null, null, [], [])), classes, classId: null };

    const year = selected.academicYear;
    const { from, to } = weekOf(clamp(wanted, year.startDate, year.endDate));
    const [rows, canOpen] = await Promise.all([
      this.sessions.lessonsBetween({ from, to, classId: selected.id }),
      this.openRule(selected.id, today, who),
    ]);

    const week = await this.build(
      { from, to },
      today,
      year.startDate,
      year.endDate,
      [year.id],
      rows.map((row) => toLesson(row, canOpen(row))),
    );
    return { ...week, classes, classId: selected.id };
  }

  /**
   * What each of the group's classes is doing now, for the line the page shows
   * while its table is collapsed. Asked separately from the week, because it is
   * about today whatever week the table shows, and it is asked every minute.
   */
  async nowForGroup(courseId: string, who: AuthenticatedPrincipal): Promise<GroupNowDto> {
    if (!(await this.courses.findOneById(courseId))) throw new NotFoundException(msg('notFound.group'));
    const today = this.clock.today();
    const time = currentTime(this.clock.timeZone);
    const linked = await this.classes.find({
      where: { courseId },
      relations: { academicYear: true },
      order: { gradeLevel: 'ASC', section: 'ASC' },
    });

    const classes = await Promise.all(
      SchoolWeekService.classesOn(linked, today).map(async (c): Promise<ClassNowDto> => {
        const [rows, canOpen] = await Promise.all([
          this.sessions.lessonsBetween({ from: today, to: addDays(today, NEXT_LESSON_DAYS), classId: c.id }),
          this.openRule(c.id, today, who),
        ]);
        const lessons = rows
          .filter((row) => row.status !== 'cancelled' && row.startTime && row.endTime)
          .sort((a, b) => a.date.localeCompare(b.date) || (a.startTime as string).localeCompare(b.startTime as string));
        const todays = lessons.filter((row) => row.date === today);
        const current = todays.find((row) => (row.startTime as string) <= time && time < (row.endTime as string));
        const next = lessons.find((row) => row.date > today || (row.startTime as string) > time);
        const over = todays.filter((row) => (row.endTime as string) <= time).length;

        let state: ClassNowDto['state'];
        if (current) state = 'lesson';
        else if (todays.length === 0) state = 'dayOff';
        else if (over === 0) state = 'beforeLessons';
        else if (over === todays.length) state = 'finished';
        else state = 'break';

        return {
          classId: c.id,
          className: className(c),
          state,
          current: current ? toLesson(current, canOpen(current)) : null,
          next: next ? toLesson(next, canOpen(next)) : null,
        };
      }),
    );
    return { today, time, classes };
  }

  /**
   * The same rules the lesson page and `open` apply, asked ahead of the click:
   * nobody opens a lesson that has not happened, opening a new one is a write,
   * and a teacher account reaches only the subjects it teaches.
   */
  private async openRule(
    classId: string,
    today: string,
    who: AuthenticatedPrincipal,
  ): Promise<(row: LessonSessionDto) => boolean> {
    const taught = await this.access.subjectsTaught(classId);
    return (row) =>
      row.date <= today &&
      (row.id ? can(who.grants, 'journal.view', 'myLessons.view') : can(who.grants, 'journal.update')) &&
      (taught === null || taught.has(row.subjectId));
  }

  /** The classes of the year a date falls in; between years, of the newest it has. */
  private static classesOn(linked: SchoolClass[], date: string): SchoolClass[] {
    const current = linked.filter((c) => c.academicYear.startDate <= date && date <= c.academicYear.endDate);
    if (current.length > 0) return current;
    const newest = linked.reduce<SchoolClass | null>(
      (best, c) => (!best || c.academicYear.startDate > best.academicYear.startDate ? c : best),
      null,
    );
    return newest ? linked.filter((c) => c.academicYearId === newest.academicYearId) : [];
  }

  // ── A student ─────────────────────────────────────────────────────────

  async forStudent(studentId: string, query: { date?: string }): Promise<StudentWeekDto> {
    if (!(await this.students.findOneById(studentId))) throw new NotFoundException(msg('notFound.student'));

    const today = this.clock.today();
    const wanted = query.date ?? today;
    const spells = await this.history.find({ where: { studentId } });
    if (spells.length === 0) return { ...(await this.build(weekOf(wanted), today, null, null, [], [])), otherMarks: [] };

    const yearIds = [...new Set(spells.map((h) => h.academicYearId))];
    const yearById = new Map((await this.years.find({ where: { id: In(yearIds) } })).map((y) => [y.id, y]));
    // A spell still open runs to the end of its year.
    const endOf = (h: StudentClassHistory): string => h.endDate ?? yearById.get(h.academicYearId)?.endDate ?? h.startDate;
    const minDate = spells.map((h) => h.startDate).reduce((a, b) => (a < b ? a : b));
    const maxDate = spells.map(endOf).reduce((a, b) => (a > b ? a : b));

    const { from, to } = weekOf(clamp(wanted, minDate, maxDate));
    const inWeek = spells.filter((h) => h.startDate <= to && endOf(h) >= from);

    // Each spell only for its own dates. A student moved on Wednesday has the old
    // class's lessons up to that day and the new one's from it; on the day itself
    // both registers list them, as the journal does, so both show.
    const perSpell = await Promise.all(
      inWeek.map(async (h) => {
        const rows = await this.sessions.lessonsBetween({ from, to, classId: h.classId });
        return rows.filter((row) => row.date >= h.startDate && row.date <= endOf(h));
      }),
    );
    const lessons = perSpell.flat().map((row) => toLesson(row, false));
    const otherMarks = await this.attachMarks(studentId, from, to, lessons);

    const week = await this.build(
      { from, to },
      today,
      minDate,
      maxDate,
      [...new Set(inWeek.map((h) => h.academicYearId))],
      lessons,
    );
    return { ...week, otherMarks };
  }

  /**
   * Put each mark on the lesson it was given in. A mark added from the Grades
   * screen names no lesson, so it goes on that subject's lesson that day, and if
   * there is none it is returned to be shown on its own. A mark is never dropped.
   */
  private async attachMarks(studentId: string, from: string, to: string, lessons: WeekLessonDto[]): Promise<WeekMarkDto[]> {
    const marks = await this.grades.find({
      where: { studentId, gradeDate: Between(from, to), voidedAt: IsNull() },
      relations: { teacher: true, lessonType: true },
      order: { createdAt: 'ASC' },
    });
    if (marks.length === 0) return [];

    const subjectIds = [...new Set(marks.map((m) => m.subjectId))];
    const subjectName = new Map(
      (await this.subjects.find({ where: { id: In(subjectIds) } })).map((s) => [s.id, s.name]),
    );

    const other: WeekMarkDto[] = [];
    for (const mark of marks) {
      const dto: WeekMarkDto = {
        id: mark.id,
        value: mark.value,
        date: mark.gradeDate,
        comment: mark.comment,
        teacherName: teacherName(mark.teacher),
        subjectName: subjectName.get(mark.subjectId) ?? '',
        ...lessonTypeRef(mark.lessonTypeId, mark.lessonType),
      };
      const home =
        (mark.lessonSessionId ? lessons.find((l) => l.sessionId === mark.lessonSessionId) : undefined) ??
        lessons.find((l) => l.date === mark.gradeDate && l.subjectId === mark.subjectId);
      if (home) home.marks.push(dto);
      else other.push(dto);
    }
    return other;
  }

  // ── The frame around them ─────────────────────────────────────────────

  private async build(
    { from, to }: { from: string; to: string },
    today: string,
    minDate: string | null,
    maxDate: string | null,
    yearIds: string[],
    lessons: WeekLessonDto[],
  ): Promise<SchoolWeekDto> {
    const [settings, slots, periods] = await Promise.all([
      this.config.getSettings(),
      this.config.listSlots(),
      yearIds.length
        ? this.periods.find({ where: { academicYearId: In(yearIds) }, order: { sequence: 'ASC' } })
        : Promise.resolve([] as GradingPeriod[]),
    ]);

    // Working days, plus any day that really has a lesson: a Saturday taught
    // before the school stopped working Saturdays does not vanish.
    const taughtOn = new Set(lessons.map((l) => l.date));
    const days = eachDate(from, to)
      .filter((date) => settings.workingDays.includes(isoWeekday(date)) || taughtOn.has(date))
      .map((date) => ({ date, weekday: isoWeekday(date) }));

    return {
      today,
      from,
      to,
      minDate,
      maxDate,
      periodName: periods.find((p) => p.startDate <= to && p.endDate >= from)?.name ?? null,
      days,
      slots,
      lessons: [...lessons].sort(
        (a, b) => a.date.localeCompare(b.date) || (a.lessonNumber ?? 99) - (b.lessonNumber ?? 99),
      ),
    };
  }
}
