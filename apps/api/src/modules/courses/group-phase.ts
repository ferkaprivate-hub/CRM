import type { DateOnly, GroupPhase } from '@edu/contracts';

/**
 * Before a group's first day, between its days, or after its last.
 *
 * A private school's group is not switched on and off by hand: it starts on its
 * start date and ends with the school year of its classes. A date that is not
 * set does not limit, so a group with neither is simply running. ISO dates
 * compare correctly as strings.
 */
export function groupPhase(startDate: DateOnly | null, endDate: DateOnly | null, today: DateOnly): GroupPhase {
  if (startDate && startDate > today) return 'notStarted';
  if (endDate && endDate < today) return 'ended';
  return 'active';
}
