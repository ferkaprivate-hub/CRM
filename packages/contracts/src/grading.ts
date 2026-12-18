import type { Timestamp } from './common';

/**
 * Grading students while taking attendance, at a course centre (the owner's
 * request of 2026-12-18, work item #26). Not a private school's marks 1–5,
 * which live in the lesson journal (`school.ts`).
 *
 * A centre keeps a list of categories in Settings. A teacher puts some of them
 * on a lesson and grades by each in points or in percent. The rules (limits,
 * conversion, who can be graded) are in `@edu/core`.
 */

/** `points` goes up to the category's most points, `percent` up to 100. */
export const GRADE_TYPES = ['points', 'percent'] as const;
export type GradeType = (typeof GRADE_TYPES)[number];

/** One row of Settings → Grading categories. */
export interface GradingCategoryDto {
  id: string;
  name: string;
  /** The highest grade in points, 1 to 1000. In percent it is always 100. */
  maxPoints: number;
  createdAt: Timestamp;
}

export interface CreateGradingCategoryInput {
  /** Unique among the centre's categories, ignoring case. */
  name: string;
  maxPoints: number;
}

/** Changes new lessons only: a lesson already graded keeps the name and limit it had. */
export type UpdateGradingCategoryInput = Partial<CreateGradingCategoryInput>;

export interface LessonGradeDto {
  studentId: string;
  /** A whole number from 0 to the limit. A student without one has no entry. */
  value: number;
}

/**
 * A category on one lesson, with the grades given. `name` and `maxPoints` are
 * the lesson's own copy, as the category was when it was put on: editing or
 * deleting the category in Settings changes nothing here.
 */
export interface LessonGradingDto {
  categoryId: string;
  name: string;
  /** For the whole lesson, not per student. */
  type: GradeType;
  maxPoints: number;
  grades: LessonGradeDto[];
}

/** A category to keep or put on the lesson, with every grade in it. */
export interface LessonGradingInput {
  categoryId: string;
  type: GradeType;
  /** Came and late only. Leave out whoever is not graded. */
  grades: LessonGradeDto[];
}
