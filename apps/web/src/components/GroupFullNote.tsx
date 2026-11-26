import { useActiveCount } from '@/queries/hooks';
import { useI18n } from '@/i18n';

/**
 * "This group is full" on the forms that add a student to a group. A warning,
 * not a refusal (the owner's decision of 2026-11-26): capacity is a guide, and
 * the person adding may know the group can take one more.
 */
export function GroupFullNote({ course }: { course: { id: string; capacity: number | null } | undefined }) {
  const { t } = useI18n();
  const capacity = course?.capacity ?? null;
  const { data } = useActiveCount(course && capacity ? course.id : '');
  if (!capacity || !data || data.total < capacity) return null;
  return (
    <div role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
      {t.groupDetail.fullWarning(data.total, capacity)}
    </div>
  );
}
