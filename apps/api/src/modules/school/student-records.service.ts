import { Injectable, NotFoundException } from '@nestjs/common';
import { In } from 'typeorm';
import type {
  ClassHistoryDto,
  OverallResult,
  StudentAcademicDto,
  StudentSubjectResultDto,
  StudentYearRecordDto,
} from '@edu/contracts';
import { msg } from '../../common/i18n';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import {
  AcademicYear,
  CurriculumItem,
  FinalGrade,
  GradingPeriod,
  Student,
  StudentClassHistory,
  StudentExit,
  Subject,
} from '../../database/entities';
import { toExitDto, toHistoryDto, toPeriodDto } from './school.serializers';

/**
 * Overall result from final grades: all 5 → excellent, all 4–5 → good, any 3
 * → satisfactory, any 2 → unsatisfactory. A subject without a final makes the
 * result incomplete rather than guessing.
 */
export function overallResult(finals: (number | null)[]): OverallResult {
  if (finals.length === 0 || finals.some((v) => v === null)) return 'incomplete';
  const values = finals as number[];
  if (values.some((v) => v <= 2)) return 'unsatisfactory';
  if (values.some((v) => v === 3)) return 'satisfactory';
  if (values.every((v) => v === 5)) return 'excellent';
  return 'good';
}

/** Where the school's classId for each year comes from, alongside the DTO. */
export interface YearRecordWithClass extends StudentYearRecordDto {
  classId: string | null;
}

@Injectable()
export class StudentRecordsService {
  private readonly students: TenantRepository<Student>;
  private readonly history: TenantRepository<StudentClassHistory>;
  private readonly exits: TenantRepository<StudentExit>;
  private readonly years: TenantRepository<AcademicYear>;
  private readonly periods: TenantRepository<GradingPeriod>;
  private readonly curriculum: TenantRepository<CurriculumItem>;
  private readonly finals: TenantRepository<FinalGrade>;
  private readonly subjects: TenantRepository<Subject>;

  constructor(repos: TenantRepositoryFactory) {
    this.students = repos.forEntity(Student);
    this.history = repos.forEntity(StudentClassHistory);
    this.exits = repos.forEntity(StudentExit);
    this.years = repos.forEntity(AcademicYear);
    this.periods = repos.forEntity(GradingPeriod);
    this.curriculum = repos.forEntity(CurriculumItem);
    this.finals = repos.forEntity(FinalGrade);
    this.subjects = repos.forEntity(Subject);
  }

  async requireStudent(id: string): Promise<Student> {
    const s = await this.students.findOneById(id);
    if (!s) throw new NotFoundException(msg('notFound.student'));
    return s;
  }

  async academic(studentId: string): Promise<StudentAcademicDto & { yearsWithClass: YearRecordWithClass[] }> {
    const student = await this.requireStudent(studentId);
    const [history, exits, finals] = await Promise.all([
      this.history.find({ where: { studentId }, relations: { schoolClass: true }, order: { startDate: 'DESC' } }),
      this.exits.find({ where: { studentId }, order: { exitDate: 'DESC' } }),
      this.finals.find({ where: { studentId } }),
    ]);

    const yearIds = [...new Set([...history.map((h) => h.academicYearId), ...finals.map((f) => f.academicYearId)])];
    const years = yearIds.length ? await this.years.find({ where: { id: In(yearIds) } }) : [];
    const yearName = new Map(years.map((y) => [y.id, y.name]));
    const historyDtos: ClassHistoryDto[] = history.map((h) => toHistoryDto(h, yearName.get(h.academicYearId) ?? ''));

    const periods = yearIds.length
      ? await this.periods.find({ where: { academicYearId: In(yearIds) }, order: { sequence: 'ASC' } })
      : [];
    const subjectIds = new Set(finals.map((f) => f.subjectId));

    const records: YearRecordWithClass[] = [];
    for (const year of [...years].sort((a, b) => b.startDate.localeCompare(a.startDate))) {
      // The class that counts for the year: the open one, else the latest.
      const memberships = history.filter((h) => h.academicYearId === year.id);
      const main = memberships.find((h) => h.endDate === null) ?? memberships[0] ?? null;
      const grade = main?.schoolClass?.gradeLevel ?? null;

      const planned = grade
        ? await this.curriculum.find({ where: { academicYearId: year.id, gradeLevel: grade, archived: false } })
        : [];
      const yearFinals = finals.filter((f) => f.academicYearId === year.id);
      const ids = [...new Set([...planned.map((p) => p.subjectId), ...yearFinals.map((f) => f.subjectId)])];
      ids.forEach((id) => subjectIds.add(id));
      const subjects = ids.length ? await this.subjects.find({ where: { id: In(ids) } }) : [];
      const yearPeriods = periods.filter((p) => p.academicYearId === year.id);

      const results: StudentSubjectResultDto[] = subjects
        .map((s) => {
          const periodFinals: Record<string, number | null> = {};
          for (const p of yearPeriods) {
            periodFinals[p.id] = yearFinals.find((f) => f.subjectId === s.id && f.gradingPeriodId === p.id)?.value ?? null;
          }
          return {
            subjectId: s.id,
            subjectName: s.name,
            periodFinals,
            yearFinal: yearFinals.find((f) => f.subjectId === s.id && f.gradingPeriodId === null)?.value ?? null,
          };
        })
        .sort((a, b) => a.subjectName.localeCompare(b.subjectName));

      records.push({
        academicYearId: year.id,
        academicYearName: year.name,
        gradeLevel: grade,
        className: main?.schoolClass ? `${main.schoolClass.gradeLevel}-${main.schoolClass.section}` : null,
        classId: main?.classId ?? null,
        periods: yearPeriods.map(toPeriodDto),
        subjects: results,
        overall: overallResult(results.map((r) => r.yearFinal)),
      });
    }

    const openRow = historyDtos.find((h) => h.endDate === null) ?? null;
    return {
      studentId: student.id,
      studentNumber: student.studentNumber,
      currentClass: openRow,
      history: historyDtos,
      exits: exits.map(toExitDto),
      years: records.map(({ classId: _classId, ...rest }) => rest),
      yearsWithClass: records,
    };
  }
}
