import type { DateOnly, GroupPhase } from '@edu/contracts';

/**
 * Before a group's first day, between its days, or after its last.
 *
 * No group is switched on and off by hand. It starts on its start date and
 * ends with the school year of its classes at a private school, or with its
 * last schedule at a course centre; either way the end is stored on the group.
 * A date that is not set does not limit, so a group with neither is simply
 * running. ISO dates compare correctly as strings.
 */
export function groupPhase(startDate: DateOnly | null, endDate: DateOnly | null, today: DateOnly): GroupPhase {
  if (startDate && startDate > today) return 'notStarted';
  if (endDate && endDate < today) return 'ended';
  return 'active';
}
