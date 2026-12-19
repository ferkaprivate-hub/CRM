import { History } from 'lucide-react';
import { Badge, EmptyState, Spinner } from '@/components/ui';
import { Pagination } from '@/components/Pagination';
import { useI18n } from '@/i18n';
import { activityActionLabel, describeActivity } from '@/i18n/activity';
import { formatDateTime } from '@/lib/format';
import { type Pages, useWithin } from '@/lib/usePages';
import { useActivity } from '@/queries/hooks';

/**
 * What happened to a student or a group, newest first, a page at a time: the
 * Activity Logs tab of both their pages. The page passes its own `pages`, so
 * its tab can show how many entries there are before anybody opens it.
 */
export function ActivityList({
  entityType,
  entityId,
  pages,
  empty,
  enabled,
}: {
  entityType: 'student' | 'course';
  entityId: string;
  pages: Pages;
  empty: string;
  enabled: boolean;
}) {
  const { t } = useI18n();
  const { data, isLoading } = useActivity(entityType, entityId, { page: pages.page, pageSize: pages.perPage }, enabled);
  useWithin(pages, data?.total);

  if (isLoading) return <Spinner />;
  if (!data?.total) return <EmptyState icon={<History size={32} />} title={t.activity.emptyTitle} description={empty} />;
  return (
    <div ref={pages.top} className="scroll-mt-[calc(5rem_+_var(--safe-top))] space-y-2">
      {data.items.map((log) => (
        <div key={log.id} className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
            <History size={16} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="break-words text-sm text-slate-900">{describeActivity(t, log)}</p>
            <p className="mt-0.5 text-xs text-slate-400">{formatDateTime(log.createdAt)}</p>
          </div>
          <Badge status="active" label={activityActionLabel(t, log.action)} />
        </div>
      ))}
      {data.total > 10 && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <Pagination {...pages} total={data.total} />
        </div>
      )}
    </div>
  );
}
