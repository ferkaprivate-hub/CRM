import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { notificationsApi } from '@/api/resources';
import { useNotifications as useNotificationsQuery } from '@/queries/hooks';
import { qk } from '@/queries/keys';

export interface Notification {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

/**
 * Notifications, backed by the API and pushed over the socket.
 *
 * The socket provider invalidates this query on `notification:new` and on
 * reconnect, so there is no subscription to manage here — and unlike the
 * previous realtime setup, a reconnect backfills whatever arrived while the
 * connection was down.
 */
export function useNotifications() {
  const client = useQueryClient();
  const { data, isLoading } = useNotificationsQuery({ pageSize: 30 });

  const notifications = (data?.items ?? []) as unknown as Notification[];
  const unreadCount = data?.unread ?? 0;

  const markAllRead = useCallback(async () => {
    await notificationsApi.markAllRead();
    await client.invalidateQueries({ queryKey: qk.notifications.all });
  }, [client]);

  const markRead = useCallback(
    async (id: string) => {
      await notificationsApi.markRead(id);
      await client.invalidateQueries({ queryKey: qk.notifications.all });
    },
    [client],
  );

  return { notifications, unreadCount, loading: isLoading, markAllRead, markRead };
}
