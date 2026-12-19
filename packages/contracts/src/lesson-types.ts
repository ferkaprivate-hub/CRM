/**
 * The types of lesson at a course centre, chosen while taking attendance (the
 * owner's request of 2026-12-18, work item #27). Not a private school's, which
 * are `LessonTypeDto` in `school.ts`.
 *
 * Every centre starts with Dars and Imtihon and adds its own in Settings. A
 * type is only a label: it changes no money, salary, debt or grade.
 */

/** The two every centre starts with. Their names are `LESSON_TYPE_NAMES` in `@edu/core`. */
export const CENTRE_LESSON_TYPE_CODES = ['lesson', 'exam'] as const;
export type CentreLessonTypeCode = (typeof CENTRE_LESSON_TYPE_CODES)[number];

export interface CentreLessonTypeDto {
  id: string;
  /**
   * Set while one of the two has not been renamed: show it in the reader's
   * language. Null: show `name`.
   */
  code: CentreLessonTypeCode | null;
  /** As the centre typed it. With a `code`, its English name, for a reader who does not know the code. */
  name: string;
  /** Dars, renamed or not: what a lesson is until another type is chosen. It cannot be deleted. */
  isDefault: boolean;
  /** Deleted in Settings. The lessons that have it keep it; it cannot be chosen for another. */
  deleted: boolean;
}

export interface CentreLessonTypeInput {
  /** Unique among the centre's types, ignoring case, the two built-in names in every language included. */
  name: string;
}
