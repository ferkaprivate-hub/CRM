/**
 * Grading students while taking attendance (course centres, work item #26).
 *
 * A category is worth a number of points set in Settings. On a lesson it is
 * graded either in those points or in percent, and percent is always out of
 * 100. The attendance window and the API judge a grade with the same functions,
 * so the field that turns red and the save that is refused cannot disagree.
 */

/** `GradeType` in `@edu/contracts`, which this package does not depend on. */
export type GradeUnit = 'points' | 'percent';

/** The most points a category may be worth. */
export const MAX_CATEGORY_POINTS = 1000;

/** Percent has one limit, whatever the category is worth. */
export const PERCENT_LIMIT = 100;

/** What a category may be worth: a whole number from 1 to `MAX_CATEGORY_POINTS`. */
export function isCategoryPoints(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_CATEGORY_POINTS;
}

/** The highest grade a category takes when it is graded this way. */
export function gradeLimit(unit: GradeUnit, maxPoints: number): number {
  return unit === 'percent' ? PERCENT_LIMIT : maxPoints;
}

/** A grade is a whole number from 0 to the limit. No grade at all is not 0: it is no row. */
export function isGrade(value: unknown, limit: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= limit;
}

/** Only someone who was at the lesson is graded: came or late, never absent or excused. */
export function canBeGraded(status: string | null | undefined): boolean {
  return status === 'present' || status === 'late';
}

/** The same grade said the other way, to the nearest whole number: 18 of 20 is 90%. */
export function convertGrade(value: number, from: GradeUnit, to: GradeUnit, maxPoints: number): number {
  if (from === to) return value;
  return to === 'percent'
    ? Math.round((value * PERCENT_LIMIT) / maxPoints)
    : Math.round((value * maxPoints) / PERCENT_LIMIT);
}

/**
 * A grade as somebody gave it: the number and what it was counted in.
 *
 * Kept like this while a register is being filled in, and only *shown*
 * converted (`gradeAs`), because converting loses: 333 of 500 is 67%, and 67%
 * of 500 is 335. From what was typed, switching there and back gives 333 again.
 */
export interface TypedGrade {
  value: number;
  unit: GradeUnit;
}

/** A typed grade in the unit its column shows now. */
export function gradeAs(typed: TypedGrade, unit: GradeUnit, maxPoints: number): number {
  return convertGrade(typed.value, typed.unit, unit, maxPoints);
}
