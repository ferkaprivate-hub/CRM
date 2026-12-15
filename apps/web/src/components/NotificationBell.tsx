import { useState, useRef, useEffect } from 'react';
import { Bell, CalendarCheck, Check, MessageSquare } from 'lucide-react';
import { useNotifications } from '@/hooks/useNotifications';
import { useI18n } from '@/i18n';
import { formatDate } from '@/lib/format';

interface NotificationBellProps {
  onOpenChat?: () => void;
  /** Any other `link` a notification carries, e.g. `crm` on the platform dashboard. */
  onNavigate?: (link: string) => void;
}

export function NotificationBell({ onOpenChat, onNavigate }: NotificationBellProps) {
  const { notifications, unreadCount, loading, markAllRead, markRead } = useNotifications();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleNotificationClick = (id: string, link: string | null) => {
    markRead(id);
    if (link === 'chat' && onOpenChat) {
      onOpenChat();
    } else if (link && link !== 'chat') {
      onNavigate?.(link);
    }
    setOpen(false);
  };

  const formatTime = (date: string) => {
    const diff = Date.now() - new Date(date).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return t.notifications.justNow;
    if (mins < 60) return t.notifications.minutesAgo(mins);
    const hours = Math.floor(mins / 60);
    if (hours < 24) return t.notifications.hoursAgo(hours);
    const days = Math.floor(hours / 24);
    if (days < 7) return t.notifications.daysAgo(days);
    return formatDate(date);
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        onClick={() => { setOpen(!open); if (!open && unreadCount > 0) markAllRead(); }}
        className="relative flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
        aria-label={t.notifications.title}
      >
        <Bell size={18} />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-4 w-4">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
            <span className="relative inline-flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[9px] font-bold text-white">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 mt-1 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <h3 className="text-sm font-semibold text-slate-900">{t.notifications.title}</h3>
            {unreadCount > 0 && (
              <button
                onClick={markAllRead}
                className="flex items-center gap-1 text-xs font-medium text-sky-600 hover:text-sky-700"
              >
                <Check size={12} />
                {t.notifications.markAllRead}
              </button>
            )}
          </div>

          <div className="max-h-96 overflow-y-auto">
            {loading ? (
              <div className="px-4 py-6 text-center text-sm text-slate-400">{t.common.loading}</div>
            ) : notifications.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
                <Bell size={24} className="text-slate-300" />
                <p className="text-sm text-slate-400">{t.notifications.empty}</p>
              </div>
            ) : (
              <div className="py-1">
                {notifications.map((n) => {
                  // The attendance reminders and the director's skipped lessons are lists, read whole (#15).
                  const attendance = n.type.startsWith('attendance.');
                  const Icon = attendance ? CalendarCheck : MessageSquare;
                  // The night's stopped students: one sentence that says where to go, so not cut off either.
                  const whole = attendance || n.type === 'task.payment_stops';
                  return (
                  <button
                    key={n.id}
                    onClick={() => handleNotificationClick(n.id, n.link)}
                    className={`flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-slate-50 ${n.readAt === null ? 'bg-sky-50/50' : ''}`}
                  >
                    <div className={`mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg ${n.type === 'chat_reply' ? 'bg-sky-100' : attendance ? 'bg-amber-100' : 'bg-slate-100'}`}>
                      <Icon size={14} className={n.type === 'chat_reply' ? 'text-sky-600' : attendance ? 'text-amber-700' : 'text-slate-500'} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-900">{n.type === 'chat_reply' ? t.notifications.chatReply : n.title}</p>
                      {n.body && (
                        <p className={`mt-0.5 text-xs text-slate-500 ${whole ? 'whitespace-pre-line break-words' : 'truncate'}`}>{n.body}</p>
                      )}
                      <p className="mt-1 text-[11px] text-slate-400">{formatTime(n.createdAt)}</p>
                    </div>
                    {n.readAt === null && <div className="mt-1.5 h-2 w-2 flex-shrink-0 rounded-full bg-sky-500" />}
                  </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
