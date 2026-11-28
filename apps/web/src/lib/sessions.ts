import type { CourseSessionDto } from '@edu/contracts';
import type { Dictionary } from '@/i18n/en';

/** Monday first, then by time — the order a schedule is read in. */
type Slot = Pick<CourseSessionDto, 'dayOfWeek' | 'startTime' | 'endTime'>;

export const bySlot = (a: Slot, b: Slot): number =>
  a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime);

/**
 * A group's week in as few lines as it takes.
 *
 * Days that share a time collapse into one line — "Mon, Wed, Fri 15:00–16:30"
 * is how a schedule is spoken, and listing the same hour three times is how a
 * card runs out of room.
 */
export function scheduleSummary(t: Dictionary, sessions: Slot[]): string[] {
  const groups = new Map<string, Slot[]>();
  for (const s of [...sessions].sort(bySlot)) {
    const key = `${s.startTime}-${s.endTime}`;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }

  return [...groups.values()].map((slots) => {
    const days = slots.map((s) => shortDay(t, s.dayOfWeek)).join(', ');
    return `${days} ${slots[0].startTime}–${slots[0].endTime}`;
  });
}

/**
 * The first syllable of a weekday.
 *
 * Taken from the full name rather than a fourth list of seven words in three
 * languages: "Dushanba" and "понедельник" both shorten the same way, and a
 * separate list is one more thing to keep in step.
 */
export function shortDay(t: Dictionary, day: number): string {
  const full = t.school.weekdays[day as 1 | 2 | 3 | 4 | 5 | 6 | 7];
  return full.slice(0, 3);
}
