import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { In, IsNull } from 'typeorm';
import type {
  AttendanceReportDto,
  AttendanceSummaryDto,
  GradeReportDto,
  GradeReportRowDto,
  MonitoringRowDto,
  SchoolMonitoringDto,
  StudentAttendanceDto,
  StudentAttendanceRowDto,
} from '@edu/contracts';
import { msg } from '../../common/i18n';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import {
  Attendance,
  ClassSubjectAssignment,
  FinalGrade,
  Grade,
  LessonSession,
  SchoolClass,
  StudentClassHistory,
  Subject,
} from '../../database/entities';
import type { AttendanceReportQueryDto, GradeReportQueryDto, StudentAttendanceQueryDto } from './dto/school.dto';
import { daysBetween } from './school.dates';
import { LessonSessionsService } from './lesson-sessions.service';
import { SchoolAccessService } from './school-access.service';
import { className, teacherName } from './school.serializers';

/** A report covers at most one academic year's worth of days. */
const MAX_REPORT_DAYS = 400;

const blank = (student: { studentId: string; fullName: string; studentNumber: number }): AttendanceSummaryDto => ({
  ...student,
  total: 0,
  present: 0,
  absent: 0,
  late: 0,
  excused: 0,
  attendancePercent: 0,
});

/** Present or late over the registers taken, to one decimal. */
const percent = (row: AttendanceSummaryDto): number =>
  row.total === 0 ? 0 : Math.round(((row.present + row.late) / row.total) * 1000) / 10;

/**
 * What administrators read: today across the whole school, attendance over a
 * period, and how a class's marks are distributed.
 *
 * None of it is stored. Every number here is derived from the registers and
 * marks teachers entered, so a correction made this afternoon changes the
 * report immediately and no second copy of the truth can drift from the first.
 */
@Injectable()
export class SchoolReportsService {
  private readonly sessions: TenantRepository<LessonSession>;
  private readonly attendance: TenantRepository<Attendance>;
  private readonly grades: TenantRepository<Grade>;
  private readonly finals: TenantRepository<FinalGrade>;
  private readonly classes: TenantRepository<SchoolClass>;
  private readonly history: TenantRepository<StudentClassHistory>;
  private readonly subjects: TenantRepository<Subject>;
  private readonly assignments: TenantRepository<ClassSubjectAssignment>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly lessonSessions: LessonSessionsService,
    private readonly access: SchoolAccessService,
  ) {
    this.sessions = repos.forEntity(LessonSession);
    this.attendance = repos.forEntity(Attendance);
    this.grades = repos.forEntity(Grade);
    this.finals = repos.forEntity(FinalGrade);
    this.classes = repos.forEntity(SchoolClass);
    this.history = repos.forEntity(StudentClassHistory);
    this.subjects = repos.forEntity(Subject);
    this.assignments = repos.forEntity(ClassSubjectAssignment);
  }

  private assertRange(from: string, to: string): void {
    if (to < from) throw new BadRequestException(msg('school.dateRangeOrder'));
    if (daysBetween(from, to) + 1 > MAX_REPORT_DAYS) {
      throw new BadRequestException(msg('school.dateRangeTooWide', { days: MAX_REPORT_DAYS }));
    }
  }

  private async requireClass(id: string): Promise<SchoolClass> {
    const c = await this.classes.findOne({ where: { id }, relations: { academicYear: true } });
    if (!c) throw new NotFoundException(msg('notFound.schoolClass'));
    return c;
  }

  // ── The day, across the school ────────────────────────────────────────

  /**
   * One day as an administrator sees it: how many lessons there are, how many
   * registers and mark sheets are finished, and which lessons are still
   * missing a register after their time has passed.
   */
  async monitoring(date: string): Promise<SchoolMonitoringDto> {
    const rows = await this.lessonSessions.day(date);
    const byClass = new Map<string, MonitoringRowDto>();
    const byTeacher = new Map<string, MonitoringRowDto>();

    const bump = (
      map: Map<string, MonitoringRowDto>,
      id: string,
      name: string,
      row: (typeof rows)[number],
    ): void => {
      const entry = map.get(id) ?? { id, name, lessons: 0, attendanceDone: 0, gradesDone: 0, absent: 0, late: 0 };
      entry.lessons += 1;
      if (row.attendanceDone) entry.attendanceDone += 1;
      if (row.gradesDone) entry.gradesDone += 1;
      entry.absent += row.absentCount;
      entry.late += row.lateCount;
      map.set(id, entry);
    };

    const totals = { present: 0, absent: 0, late: 0, excused: 0, expectedStudents: 0 };
    for (const row of rows) {
      bump(byClass, row.classId, row.className, row);
      if (row.teacherId) bump(byTeacher, row.teacherId, row.teacherName ?? '', row);
      totals.present += row.presentCount;
      totals.absent += row.absentCount;
      totals.late += row.lateCount;
      totals.excused += row.excusedCount;
      totals.expectedStudents += row.studentCount;
    }

    const byName = (a: MonitoringRowDto, b: MonitoringRowDto) => a.name.localeCompare(b.name);
    return {
      date,
      lessons: rows.length,
      attendanceDone: rows.filter((r) => r.attendanceDone).length,
      gradesDone: rows.filter((r) => r.gradesDone).length,
      ...totals,
      classes: [...byClass.values()].sort(byName),
      teachers: [...byTeacher.values()].sort(byName),
      missing: rows.filter((r) => !r.attendanceDone && r.status !== 'cancelled'),
    };
  }

  // ── Attendance ────────────────────────────────────────────────────────

  /**
   * A class's attendance over a stretch of days.
   *
   * The denominator is each student's own register lines, not the number of
   * lessons: a student who joined in March is not marked down for February,
   * and a lesson whose register was never taken counts against nobody.
   */
  async attendanceReport(q: AttendanceReportQueryDto): Promise<AttendanceReportDto> {
    this.assertRange(q.from, q.to);
    const schoolClass = await this.requireClass(q.classId);

    const sessions = await this.sessions
      .createQueryBuilder('s')
      .andWhere('s.class_id = :classId', { classId: q.classId })
      .andWhere('s.date BETWEEN :from AND :to', { from: q.from, to: q.to })
      .getMany();
    const sessionIds = sessions.map((s) => s.id);

    const members = await this.history
      .createQueryBuilder('h')
      .innerJoinAndSelect('h.student', 'st')
      .andWhere('h.class_id = :classId', { classId: q.classId })
      .andWhere('h.start_date <= :to', { to: q.to })
      .andWhere('(h.end_date IS NULL OR h.end_date >= :from)', { from: q.from })
      .getMany();

    const summaries = new Map<string, AttendanceSummaryDto>();
    for (const h of members) {
      if (summaries.has(h.studentId)) continue;
      summaries.set(
        h.studentId,
        blank({
          studentId: h.studentId,
          fullName: `${h.student.firstName} ${h.student.lastName}`.trim(),
          studentNumber: h.student.studentNumber,
        }),
      );
    }

    if (sessionIds.length > 0) {
      const rows = await this.attendance.find({ where: { lessonSessionId: In(sessionIds) } });
      for (const row of rows) {
        const summary = summaries.get(row.studentId);
        if (!summary) continue;
        summary.total += 1;
        summary[row.status] += 1;
      }
    }

    return {
      classId: schoolClass.id,
      className: className(schoolClass),
      from: q.from,
      to: q.to,
      sessions: sessions.length,
      rows: [...summaries.values()]
        .map((r) => ({ ...r, attendancePercent: percent(r) }))
        .sort((a, b) => a.fullName.localeCompare(b.fullName)),
    };
  }

  /** One student's register lines, for the Attendance tab on their profile. */
  async studentAttendance(studentId: string, q: StudentAttendanceQueryDto): Promise<StudentAttendanceDto> {
    this.assertRange(q.from, q.to);
    const rows = await this.attendance
      .createQueryBuilder('a')
      .innerJoinAndSelect('a.lessonSession', 's')
      .leftJoinAndSelect('s.subject', 'sub')
      .leftJoinAndSelect('s.timeSlot', 'ts')
      .andWhere('a.student_id = :studentId', { studentId })
      .andWhere('s.date BETWEEN :from AND :to', { from: q.from, to: q.to })
      .orderBy('s.date', 'DESC')
      .getMany();

    const summary = blank({ studentId, fullName: '', studentNumber: 0 });
    const list: StudentAttendanceRowDto[] = rows.map((a) => {
      summary.total += 1;
      summary[a.status] += 1;
      return {
        sessionId: a.lessonSessionId,
        date: a.lessonSession.date,
        lessonNumber: a.lessonSession.timeSlot?.lessonNumber ?? null,
        subjectId: a.lessonSession.subjectId,
        subjectName: a.lessonSession.subject?.name ?? '',
        status: a.status,
        reason: a.reason,
      };
    });

    return {
      studentId,
      from: q.from,
      to: q.to,
      summary: { ...summary, attendancePercent: percent(summary) },
      rows: list,
    };
  }

  // ── Grades ────────────────────────────────────────────────────────────

  /**
   * How a class's marks fall in one grading period, subject by subject: the
   * spread of values, the average, and how many confirmed period grades were
   * a pass.
   */
  async gradeReport(q: GradeReportQueryDto): Promise<GradeReportDto> {
    const schoolClass = await this.requireClass(q.classId);
    const period = await this.access.requirePeriod(q.gradingPeriodId);
    if (period.academicYearId !== schoolClass.academicYearId) {
      throw new BadRequestException(msg('school.periodOtherYear'));
    }

    const [marks, finals, assignments] = await Promise.all([
      this.grades.find({
        where: { classId: q.classId, gradingPeriodId: period.id, voidedAt: IsNull() },
      }),
      this.finals.find({ where: { classId: q.classId, gradingPeriodId: period.id } }),
      this.assignments.find({ where: { classId: q.classId }, relations: { subject: true, teacher: true } }),
    ]);

    const subjectIds = [...new Set([...assignments.map((a) => a.subjectId), ...marks.map((g) => g.subjectId)])];
    const subjects = subjectIds.length ? await this.subjects.find({ where: { id: In(subjectIds) } }) : [];

    const rows: GradeReportRowDto[] = subjects.map((subject) => {
      const mine = marks.filter((g) => g.subjectId === subject.id);
      const counts: Record<string, number> = {};
      for (const g of mine) counts[String(g.value)] = (counts[String(g.value)] ?? 0) + 1;
      const confirmed = finals.filter((f) => f.subjectId === subject.id);
      const assignment = assignments.find((a) => a.subjectId === subject.id);
      return {
        subjectId: subject.id,
        subjectName: subject.name,
        teacherName: teacherName(assignment?.teacher),
        counts,
        marks: mine.length,
        average: mine.length
          ? Math.round((mine.reduce((sum, g) => sum + g.value, 0) / mine.length) * 100) / 100
          : null,
        passRate: confirmed.length
          ? Math.round((confirmed.filter((f) => f.value >= 3).length / confirmed.length) * 1000) / 10
          : null,
      };
    });

    return {
      classId: schoolClass.id,
      className: className(schoolClass),
      gradingPeriodId: period.id,
      periodName: period.name,
      rows: rows.sort((a, b) => a.subjectName.localeCompare(b.subjectName)),
    };
  }
}
