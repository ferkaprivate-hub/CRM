import type { CentreLessonTypeDto } from '@edu/contracts';
import type { Dictionary } from '@/i18n';

/** One of the two every centre starts with is in the reader's language until it is renamed. */
export const centreLessonTypeLabel = (t: Dictionary, type: CentreLessonTypeDto): string =>
  type.code ? t.lessonTypes.builtin[type.code] : type.name;

/**
 * The choice of a lesson's type while its register is being filled in: what it
 * shows now and what can be picked. `picked` is null until somebody picks, so an
 * untouched choice goes on showing what the lesson has.
 *
 * A type deleted in Settings stays on offer only where it is the lesson's own.
 * One picked here and deleted meanwhile is still shown, as deleted: the server
 * has refused it, and the person chooses another.
 */
export function lessonTypeChoice(
  own: CentreLessonTypeDto,
  picked: CentreLessonTypeDto | null,
  types: CentreLessonTypeDto[] = [],
): { value: CentreLessonTypeDto; options: CentreLessonTypeDto[] } {
  const options = types.some((type) => type.id === own.id) ? types : [...types, own];
  const value = options.find((type) => type.id === (picked ?? own).id) ?? { ...(picked ?? own), deleted: true };
  return { value, options };
}
