import { canBeGraded, gradeAs, gradeLimit, isGrade, type TypedGrade } from '@edu/core';
import type { AttendanceStatus, GradeType, GradingCategoryDto, LessonDetailDto, LessonGradingInput } from '@edu/contracts';

/**
 * The grades on a register while it is being filled in (course centres). The
 * rules are `@edu/core`'s (`grading.ts`), the same ones the server refuses by.
 */

/** A category put on the lesson: one column of the register. */
export interface GradeColumn {
  categoryId: string;
  name: string;
  type: GradeType;
  maxPoints: number;
}

export interface GradeDraft {
  columns: GradeColumn[];
  /**
   * By category, then student: each grade as it was typed, in the type the
   * column had then. Switching the type changes only what is shown, so
   * switching back shows the typed number again. A student marked absent keeps
   * theirs here until the save, in case the mark was a slip.
   */
  typed: Record<string, Record<string, TypedGrade>>;
}

export const gradesOf = (detail: LessonDetailDto): GradeDraft => ({
  columns: (detail.grading ?? []).map(({ categoryId, name, type, maxPoints }) => ({ categoryId, name, type, maxPoints })),
  typed: Object.fromEntries(
    (detail.grading ?? []).map((c) => [
      c.categoryId,
      Object.fromEntries(c.grades.map((g) => [g.studentId, { value: g.value, unit: c.type }])),
    ]),
  ),
});

/**
 * The columns with the name and limit the server will judge them by: the
 * lesson's own copy of a category already on it, otherwise the category as it
 * is in Settings now, which may have been edited since it was put on.
 */
export function currentColumns(
  columns: GradeColumn[],
  detail: LessonDetailDto,
  categories: GradingCategoryDto[] | undefined,
): GradeColumn[] {
  return columns.map((column) => {
    const source =
      detail.grading?.find((c) => c.categoryId === column.categoryId) ?? categories?.find((c) => c.id === column.categoryId);
    return source ? { ...column, name: source.name, maxPoints: source.maxPoints } : column;
  });
}

/** What a student's field shows, or null for an empty one. */
export function shownGrade(draft: GradeDraft, column: GradeColumn, studentId: string): number | null {
  const typed = draft.typed[column.categoryId]?.[studentId];
  return typed ? gradeAs(typed, column.type, column.maxPoints) : null;
}

export const overLimit = (column: GradeColumn, value: number | null): boolean =>
  value !== null && !isGrade(value, gradeLimit(column.type, column.maxPoints));

/** Who is graded now: the marks on screen decide, not the saved ones. */
export const gradedStudents = (
  detail: LessonDetailDto,
  marks: Record<string, { status: AttendanceStatus } | undefined>,
): string[] => detail.students.map((s) => s.studentId).filter((id) => canBeGraded(marks[id]?.status));

/** The whole of the lesson's grading, as the server wants it. */
export const gradingInput = (draft: GradeDraft, columns: GradeColumn[], students: string[]): LessonGradingInput[] =>
  columns.map((column) => ({
    categoryId: column.categoryId,
    type: column.type,
    grades: students.flatMap((studentId) => {
      const value = shownGrade(draft, column, studentId);
      return value === null ? [] : [{ studentId, value }];
    }),
  }));
