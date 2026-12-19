import { BadRequestException, Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import type { AttendanceStatus, LessonGradingDto, LessonGradingInput } from '@edu/contracts';
import { canBeGraded, gradeLimit, isGrade } from '@edu/core';
import { msg } from '../../common/i18n';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import { CourseLessonCategory, CourseLessonGrade, GradingCategory } from '../../database/entities';

/** Someone on a lesson's register, with the mark they have once the save is through. */
export interface RegisterEntry {
  fullName: string;
  status: AttendanceStatus | null;
}

/**
 * The grades given on a lesson while taking its attendance (course centres).
 *
 * Read and written only through the lesson itself (`CourseLessonsService`), so
 * a grade has exactly the attendance's own rules: who may, the 21:00 close, no
 * future lesson, stopped students, the organization's lock and one transaction.
 * Nothing here touches money, salaries or the parents' table.
 */
@Injectable()
export class LessonGradesService {
  private readonly categories: TenantRepository<GradingCategory>;
  private readonly onLesson: TenantRepository<CourseLessonCategory>;
  private readonly grades: TenantRepository<CourseLessonGrade>;

  constructor(repos: TenantRepositoryFactory) {
    this.categories = repos.forEntity(GradingCategory);
    this.onLesson = repos.forEntity(CourseLessonCategory);
    this.grades = repos.forEntity(CourseLessonGrade);
  }

  /**
   * What a lesson is graded by, with the grades of those who can have one. The
   * filter is for the version before this one: while it was still answering, it
   * could mark a graded student absent without taking the grade away.
   */
  async ofLesson(lessonId: string, marks: ReadonlyMap<string, { status: AttendanceStatus | null }>): Promise<LessonGradingDto[]> {
    return (await this.load(lessonId)).map((c) => ({
      categoryId: c.categoryId,
      name: c.name,
      type: c.type,
      maxPoints: c.maxPoints,
      grades: c.grades
        .filter((g) => canBeGraded(marks.get(g.studentId)?.status))
        .map((g) => ({ studentId: g.studentId, value: g.value })),
    }));
  }

  /**
   * Save what came with the attendance. Left out (the Teacher app, a page opened
   * before grading existed), everything stays except the grades of students now
   * absent or excused; a list, `[]` included, is the whole of it.
   */
  async save(
    lessonId: string,
    grading: LessonGradingInput[] | undefined,
    register: ReadonlyMap<string, RegisterEntry>,
    stopped: ReadonlyMap<string, string>,
  ): Promise<void> {
    const before = await this.load(lessonId);
    if (grading === undefined) {
      for (const grade of before.flatMap((c) => c.grades)) {
        if (!canBeGraded(register.get(grade.studentId)?.status)) await this.grades.delete(grade.id);
      }
      return;
    }

    const columns = await this.columnsFor(grading, before);
    this.assertGrades(grading, columns, register, stopped);

    const kept = new Set(grading.map((c) => c.categoryId));
    for (const gone of before) if (!kept.has(gone.categoryId)) await this.onLesson.delete(gone.id);

    const changed: Partial<CourseLessonGrade>[] = [];
    for (const [position, input] of grading.entries()) {
      const column = columns.get(input.categoryId)!;
      const row = before.find((c) => c.categoryId === input.categoryId);
      let id = row?.id;
      if (!row) {
        id = (await this.onLesson.save({ lessonId, ...column, type: input.type, position })).id;
      } else if (row.type !== input.type || row.position !== position) {
        await this.onLesson.update(row.id, { type: input.type, position } as Partial<CourseLessonCategory>);
      }

      const existing = new Map((row?.grades ?? []).map((g) => [g.studentId, g]));
      for (const { studentId, value } of input.grades) {
        const grade = existing.get(studentId);
        existing.delete(studentId);
        if (grade?.value === value) continue;
        changed.push({ ...(grade ? { id: grade.id } : {}), lessonCategoryId: id, studentId, value });
      }
      // Whoever was graded and is not in the list any more.
      for (const gone of existing.values()) await this.grades.delete(gone.id);
    }
    if (changed.length > 0) await this.grades.save(changed);
  }

  private load(lessonId: string): Promise<CourseLessonCategory[]> {
    return this.onLesson.find({ where: { lessonId }, relations: { grades: true }, order: { position: 'ASC' } });
  }

  /**
   * The name and limit each category has on this lesson: the lesson's own copy
   * when it is already on it, deleted in Settings or not, and otherwise the
   * category as it is now, which has to be this organization's and not deleted.
   */
  private async columnsFor(
    grading: LessonGradingInput[],
    before: CourseLessonCategory[],
  ): Promise<Map<string, { categoryId: string; name: string; maxPoints: number }>> {
    const columns = new Map(
      before.map((c) => [c.categoryId, { categoryId: c.categoryId, name: c.name, maxPoints: c.maxPoints }]),
    );
    const added = grading.map((c) => c.categoryId).filter((id) => !columns.has(id));
    const found = added.length ? await this.categories.find({ where: { id: In(added) } }) : [];
    for (const id of added) {
      const category = found.find((c) => c.id === id);
      if (!category) throw new BadRequestException(msg('notFound.gradingCategory'));
      if (category.archivedAt) throw new BadRequestException(msg('grading.categoryDeleted', { category: category.name }));
      columns.set(id, { categoryId: id, name: category.name, maxPoints: category.maxPoints });
    }
    return columns;
  }

  private assertGrades(
    grading: LessonGradingInput[],
    columns: ReadonlyMap<string, { name: string; maxPoints: number }>,
    register: ReadonlyMap<string, RegisterEntry>,
    stopped: ReadonlyMap<string, string>,
  ): void {
    const seen = new Set<string>();
    for (const { categoryId, type, grades } of grading) {
      const { name: category, maxPoints } = columns.get(categoryId)!;
      if (seen.has(categoryId)) throw new BadRequestException(msg('grading.categoryTwice', { category }));
      seen.add(categoryId);

      const limit = gradeLimit(type, maxPoints);
      const graded = new Set<string>();
      for (const { studentId, value } of grades) {
        const student = register.get(studentId);
        if (!student) {
          const name = stopped.get(studentId);
          throw new BadRequestException(name ? msg('attendance.studentStopped', { name }) : msg('lesson.studentNotInGroup'));
        }
        const name = student.fullName;
        if (!canBeGraded(student.status)) throw new BadRequestException(msg('grading.notAtLesson', { name }));
        if (graded.has(studentId)) throw new BadRequestException(msg('grading.studentTwice', { name, category }));
        graded.add(studentId);
        if (!isGrade(value, limit)) throw new BadRequestException(msg('grading.outOfRange', { name, category, limit }));
      }
    }
  }
}
