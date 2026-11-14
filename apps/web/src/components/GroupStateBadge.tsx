import { Badge } from '@/components/ui';
import type { Course } from '@/types/database';

/**
 * Says so when a group is not running. A private school's group follows its
 * dates (not started, ended); a course centre's is switched off by hand.
 */
export function GroupStateBadge({ course }: { course: Pick<Course, 'phase' | 'isActive'> }) {
  if (course.phase) return course.phase === 'active' ? null : <Badge status={course.phase} />;
  return course.isActive ? null : <Badge status="inactive" />;
}
