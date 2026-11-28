import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { In, IsNull } from 'typeorm';
import type {
  FinalGradeDto,
  GradeDto,
  JournalDto,
  JournalRowDto,
  YearJournalDto,
  YearJournalRowDto,
} from '@edu/contracts';
import { msg } from '../../common/i18n';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import {
  ClassSubjectAssignment,
  CurriculumItem,
  FinalGrade,
  Grade,
  GradingPeriod,
  SchoolClass,
  StudentClassHistory,
  Subject,
} from '../../database/entities';
import type {
  CreateGradeDto,
  JournalQueryDto,
  SetFinalGradeDto,
  UpdateGradeDto,
  YearJournalQueryDto,
} from './dto/school.dto';
import { SchoolAccessService } from './school-access.service';
import { SchoolConfigService } from './school-config.service';
import { className, teacherName, toFinalGradeDto, toGradeDto, toPeriodDto } from './school.serializers';

/** Rounded average, halves up (4.5 → 5): the suggestion a teacher confirms. */
export function suggest(values: number[]): number | null {
  if (values.length === 0) return null;
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.min(5, Math.max(1, Math.floor(avg + 0.5)));
}

/**
 * Marks, and the period and year grades built from them.
 *
 * Every mark is traceable (student, subject, class, period, teacher, who typed
 * it, when). The system suggests period and year grades but never stores a
 * suggestion — a person confirms the final value. A locked period, or a closed
 * year, cannot be changed by anyone until it is reopened.
 */
@Injectable()
export class GradesService {
  private readonly grades: TenantRepository<Grade>;
  private readonly finals: TenantRepository<FinalGrade>;
  private readonly history: TenantRepository<StudentClassHistory>;
  private readonly classes: TenantRepository<SchoolClass>;
  private readonly periods: TenantRepository<GradingPeriod>;
  private readonly subjects: TenantRepository<Subject>;
  private readonly assignments: TenantRepository<ClassSubjectAssignment>;
  private readonly curriculum: TenantRepository<CurriculumItem>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly access: SchoolAccessService,
    private readonly config: SchoolConfigService,
  ) {
    this.grades = repos.forEntity(Grade);
    this.finals = repos.forEntity(FinalGrade);
    this.history = repos.forEntity(StudentClassHistory);
    this.classes = repos.forEntity(SchoolClass);
    this.periods = repos.forEntity(GradingPeriod);
    this.subjects = repos.forEntity(Subject);
    this.assignments = repos.forEntity(ClassSubjectAssignment);
    this.curriculum = repos.forEntity(CurriculumItem);
  }

  /**
   * The kind of lesson a mark belongs to: the one asked for, else the kind the
   * curriculum plans for this subject, else the school's plain lesson. A mark
   * always names a type, so every report can group by one.
   */
  private async resolveLessonType(
    c: SchoolClass,
    subjectId: string,
    asked: string | null | undefined,
  ): Promise<string | null> {
    if (asked) {
      await this.config.requireLessonType(asked);
      return asked;
    }
    const planned = await this.curriculum.findOne({
      where: { academicYearId: c.academicYearId, gradeLevel: c.gradeLevel, subjectId },
    });
    return planned?.lessonTypeId ?? (await this.config.defaultLessonTypeId());
  }

  private async requireClass(id: string): Promise<SchoolClass> {
    const c = await this.classes.findOne({ where: { id }, relations: { academicYear: true } });
    if (!c) throw new NotFoundException(msg('notFound.schoolClass'));
    return c;
  }

  private async requireSubject(id: string): Promise<Subject> {
    const s = await this.subjects.findOneById(id);
    if (!s) throw new NotFoundException(msg('notFound.subject'));
    return s;
  }

  private async periodOfClass(periodId: string, c: SchoolClass): Promise<GradingPeriod> {
    const period = await this.access.requirePeriod(periodId);
    if (period.academicYearId !== c.academicYearId) throw new BadRequestException(msg('school.periodOtherYear'));
    return period;
  }

  /** Students who were in the class at any point between `from` and `to`. */
  private async membersBetween(classId: string, from: string, to: string) {
    const rows = await this.history
      .createQueryBuilder('h')
      .innerJoinAndSelect('h.student', 'st')
      .andWhere('h.class_id = :classId', { classId })
      .andWhere('h.start_date <= :to', { to })
      .andWhere('(h.end_date IS NULL OR h.end_date >= :from)', { from })
      .getMany();
    const seen = new Map<string, { studentId: string; fullName: string; studentNumber: number }>();
    for (const h of rows) {
      if (!seen.has(h.studentId)) {
        seen.set(h.studentId, {
          studentId: h.studentId,
          fullName: `${h.student.firstName} ${h.student.lastName}`.trim(),
          studentNumber: h.student.studentNumber,
        });
      }
    }
    return [...seen.values()].sort((a, b) => a.fullName.localeCompare(b.fullName));
  }

  private async wasInClassOn(studentId: string, classId: string, date: string): Promise<boolean> {
    const count = await this.history
      .createQueryBuilder('h')
      .andWhere('h.student_id = :studentId', { studentId })
      .andWhere('h.class_id = :classId', { classId })
      .andWhere('h.start_date <= :date', { date })
      .andWhere('(h.end_date IS NULL OR h.end_date >= :date)', { date })
      .getCount();
    return count > 0;
  }

  async journal(q: JournalQueryDto): Promise<JournalDto> {
    await this.access.assertCanTeach(q.classId, q.subjectId);
    const c = await this.requireClass(q.classId);
    const subject = await this.requireSubject(q.subjectId);
    const period = await this.periodOfClass(q.gradingPeriodId, c);

    const members = await this.membersBetween(c.id, period.startDate, period.endDate);
    const ids = members.map((m) => m.studentId);
    const [grades, finals] = ids.length
      ? await Promise.all([
          this.grades.find({
            where: {
              classId: c.id,
              subjectId: subject.id,
              gradingPeriodId: period.id,
              voidedAt: IsNull(),
              studentId: In(ids),
            },
            relations: { teacher: true, lessonType: true },
            order: { gradeDate: 'ASC', createdAt: 'ASC' },
          }),
          this.finals.find({ where: { subjectId: subject.id, gradingPeriodId: period.id, studentId: In(ids) } }),
        ])
      : [[], []];

    const rows: JournalRowDto[] = members.map((m) => {
      const mine = grades.filter((g) => g.studentId === m.studentId);
      const final = finals.find((f) => f.studentId === m.studentId);
      return {
        ...m,
        grades: mine.map((g) => toGradeDto(g, teacherName(g.teacher))),
        suggestedFinal: suggest(mine.map((g) => g.value)),
        final: final ? toFinalGradeDto(final) : null,
      };
    });

    return {
      classId: c.id,
      className: className(c),
      subjectId: subject.id,
      subjectName: subject.name,
      period: toPeriodDto(period),
      canEdit: !period.locked && c.academicYear.status !== 'closed',
      rows,
    };
  }

  async yearJournal(q: YearJournalQueryDto): Promise<YearJournalDto> {
    await this.access.assertCanTeach(q.classId, q.subjectId);
    const c = await this.requireClass(q.classId);
    const subject = await this.requireSubject(q.subjectId);
    const periods = await this.periods.find({ where: { academicYearId: c.academicYearId }, order: { sequence: 'ASC' } });

    const members = await this.membersBetween(c.id, c.academicYear.startDate, c.academicYear.endDate);
    const ids = members.map((m) => m.studentId);
    const finals = ids.length
      ? await this.finals.find({
          where: { subjectId: subject.id, academicYearId: c.academicYearId, studentId: In(ids) },
        })
      : [];

    const rows: YearJournalRowDto[] = members.map((m) => {
      const periodFinals: Record<string, number | null> = {};
      for (const p of periods) {
        periodFinals[p.id] = finals.find((f) => f.studentId === m.studentId && f.gradingPeriodId === p.id)?.value ?? null;
      }
      const yearFinal = finals.find((f) => f.studentId === m.studentId && f.gradingPeriodId === null);
      return {
        ...m,
        periodFinals,
        suggestedFinal: suggest(Object.values(periodFinals).filter((v): v is number => v !== null)),
        final: yearFinal ? toFinalGradeDto(yearFinal) : null,
      };
    });

    return {
      classId: c.id,
      className: className(c),
      subjectId: subject.id,
      subjectName: subject.name,
      periods: periods.map(toPeriodDto),
      canEdit: c.academicYear.status !== 'closed',
      rows,
    };
  }

  private async assertEditable(classId: string, subjectId: string, periodId: string) {
    await this.access.assertCanTeach(classId, subjectId);
    const c = await this.requireClass(classId);
    await this.access.assertYearOpen(c.academicYear);
    const period = await this.periodOfClass(periodId, c);
    this.access.assertPeriodOpen(period);
    return { c, period };
  }

  private assertDateInPeriod(date: string, period: GradingPeriod): void {
    if (date < period.startDate || date > period.endDate) {
      throw new BadRequestException(
        msg('school.gradeDateOutsidePeriod', { period: period.name, start: period.startDate, end: period.endDate }),
      );
    }
  }

  private async requireGrade(id: string): Promise<Grade> {
    const g = await this.grades.findOne({
      where: { id, voidedAt: IsNull() },
      relations: { teacher: true, lessonType: true },
    });
    if (!g) throw new NotFoundException(msg('notFound.grade'));
    return g;
  }

  async createGrade(dto: CreateGradeDto): Promise<GradeDto> {
    const { c, period } = await this.assertEditable(dto.classId, dto.subjectId, dto.gradingPeriodId);
    this.assertDateInPeriod(dto.gradeDate, period);
    if (!(await this.wasInClassOn(dto.studentId, c.id, dto.gradeDate))) {
      throw new BadRequestException(msg('school.studentNotInClassOnDate'));
    }
    const assignment = await this.assignments.findOne({ where: { classId: c.id, subjectId: dto.subjectId } });
    // Marks only in what the class studies (the owner's decision of 2026-11-26).
    if (!assignment) throw new BadRequestException(msg('school.subjectNotTaught'));
    const actor = this.access.actor();
    const saved = await this.grades.save(
      this.grades.create({
        studentId: dto.studentId,
        subjectId: dto.subjectId,
        classId: c.id,
        academicYearId: c.academicYearId,
        gradingPeriodId: period.id,
        teacherId: assignment?.teacherId ?? null,
        value: dto.value,
        lessonTypeId: await this.resolveLessonType(c, dto.subjectId, dto.lessonTypeId),
        gradeDate: dto.gradeDate,
        comment: dto.comment?.trim() || null,
        enteredByType: actor.type,
        enteredById: actor.id,
      }),
    );
    const g = await this.requireGrade(saved.id);
    return toGradeDto(g, teacherName(g.teacher));
  }

  async updateGrade(id: string, dto: UpdateGradeDto): Promise<GradeDto> {
    const current = await this.requireGrade(id);
    const { period } = await this.assertEditable(current.classId, current.subjectId, current.gradingPeriodId);
    if (dto.gradeDate !== undefined && dto.gradeDate !== current.gradeDate) {
      this.assertDateInPeriod(dto.gradeDate, period);
      if (!(await this.wasInClassOn(current.studentId, current.classId, dto.gradeDate))) {
        throw new BadRequestException(msg('school.studentNotInClassOnDate'));
      }
    }
    if (dto.lessonTypeId) await this.config.requireLessonType(dto.lessonTypeId);
    await this.grades.update(id, {
      ...(dto.value !== undefined ? { value: dto.value } : {}),
      ...(dto.lessonTypeId !== undefined ? { lessonTypeId: dto.lessonTypeId } : {}),
      ...(dto.gradeDate !== undefined ? { gradeDate: dto.gradeDate } : {}),
      ...(dto.comment !== undefined ? { comment: dto.comment?.trim() || null } : {}),
    } as Partial<Grade>);
    const g = await this.requireGrade(id);
    return toGradeDto(g, teacherName(g.teacher));
  }

  /** Voided, not deleted: the mark stays on record, out of every average. */
  async voidGrade(id: string): Promise<GradeDto> {
    const current = await this.requireGrade(id);
    await this.assertEditable(current.classId, current.subjectId, current.gradingPeriodId);
    await this.grades.update(id, { voidedAt: new Date() } as Partial<Grade>);
    return toGradeDto(current, teacherName(current.teacher));
  }

  async setFinal(dto: SetFinalGradeDto): Promise<FinalGradeDto> {
    await this.access.assertCanTeach(dto.classId, dto.subjectId);
    const c = await this.requireClass(dto.classId);
    await this.access.assertYearOpen(c.academicYear);
    if (!(await this.assignments.exists({ classId: c.id, subjectId: dto.subjectId }))) {
      throw new BadRequestException(msg('school.subjectNotTaught'));
    }
    if (dto.gradingPeriodId) {
      const period = await this.periodOfClass(dto.gradingPeriodId, c);
      this.access.assertPeriodOpen(period);
    }
    const inClass = await this.history
      .createQueryBuilder('h')
      .andWhere('h.student_id = :sid', { sid: dto.studentId })
      .andWhere('h.class_id = :cid', { cid: c.id })
      .getCount();
    if (!inClass) throw new BadRequestException(msg('school.notInClass'));

    const actor = this.access.actor();
    const existing = await this.finals.findOne({
      where: {
        studentId: dto.studentId,
        subjectId: dto.subjectId,
        academicYearId: c.academicYearId,
        gradingPeriodId: dto.gradingPeriodId ?? IsNull(),
      },
    });
    if (existing) {
      await this.finals.update(existing.id, {
        value: dto.value,
        classId: c.id,
        confirmedByType: actor.type,
        confirmedById: actor.id,
      } as Partial<FinalGrade>);
      return toFinalGradeDto((await this.finals.findOneById(existing.id))!);
    }
    const saved = await this.finals.save(
      this.finals.create({
        studentId: dto.studentId,
        subjectId: dto.subjectId,
        classId: c.id,
        academicYearId: c.academicYearId,
        gradingPeriodId: dto.gradingPeriodId ?? null,
        value: dto.value,
        confirmedByType: actor.type,
        confirmedById: actor.id,
      }),
    );
    return toFinalGradeDto(saved);
  }
}
