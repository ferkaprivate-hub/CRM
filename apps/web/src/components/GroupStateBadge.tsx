import { Badge } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import type { Course } from '@/types/database';

/**
 * Where a group is, by its dates: not started, running or ended. Nobody
 * switches a group on or off by hand. A course centre's group always says it,
 * "Faol" included (the owner's decision); a private school's only when the
 * group is not running.
 */
export function GroupStateBadge({ course }: { course: Pick<Course, 'phase'> }) {
  const { organization } = useAuth();
  if (course.phase === 'active' && organization?.type === 'private_school') return null;
  return <Badge status={course.phase} />;
}
