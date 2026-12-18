/**
 * The types of lesson at a course centre (work item #27), and when two of them
 * have the same name.
 *
 * Every centre starts with two, Dars and Imtihon. Until the centre renames one,
 * every reader sees it in their own language, so it goes by three names at once
 * and nobody can add a second "Imtihon" as "Exam". The API refuses by these
 * rules, and the screens take the two names from here.
 */

/** `CentreLessonTypeCode` in `@edu/contracts`, which this package does not depend on. */
export type LessonTypeCode = 'lesson' | 'exam';

/** What the two types are called until a centre renames them. */
export const LESSON_TYPE_NAMES: Record<LessonTypeCode, Record<'uz' | 'ru' | 'en', string>> = {
  lesson: { uz: 'Dars', ru: 'Занятие', en: 'Lesson' },
  exam: { uz: 'Imtihon', ru: 'Экзамен', en: 'Exam' },
};

/** `code` is null for a type the centre added itself; `name` is null until one of the two is renamed. */
export interface NamedLessonType {
  code: LessonTypeCode | null;
  name: string | null;
}

/** Every name a type is shown by: the one typed, or the three of a type never renamed. */
function shownNames({ code, name }: NamedLessonType): string[] {
  if (name !== null) return [name];
  return code ? Object.values(LESSON_TYPE_NAMES[code]) : [];
}

/** Whether some reader would see one name for both, ignoring case (Cyrillic too). */
export function sameLessonTypeName(a: NamedLessonType, b: NamedLessonType): boolean {
  const names = new Set(shownNames(a).map((name) => name.toLowerCase()));
  return shownNames(b).some((name) => names.has(name.toLowerCase()));
}

/**
 * The name to keep for a type when one is typed for it. Its own name in some
 * language is no new name, so it stays translated: saving the form unchanged
 * renames nothing, and typing "Imtihon" again undoes an earlier renaming.
 */
export function lessonTypeNameToKeep(code: LessonTypeCode | null, typed: string): string | null {
  return code && shownNames({ code, name: null }).includes(typed) ? null : typed;
}
