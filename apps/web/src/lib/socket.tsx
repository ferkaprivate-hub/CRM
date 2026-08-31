import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { io, type Socket } from 'socket.io-client';
import { useAuth } from '@/lib/auth';
import { qk } from '@/queries/keys';

interface SocketContextValue {
  socket: Socket | null;
  /** False while disconnected, so the UI can show a degraded indicator. */
  connected: boolean;
  subscribeThread: (threadId: string) => void;
  unsubscribeThread: (threadId: string) => void;
}

const SocketContext = createContext<SocketContextValue | undefined>(undefined);

/** Fallback poll interval while the socket is down. */
const DEGRADED_POLL_MS = 60_000;

/**
 * The realtime connection.
 *
 * Authenticated by the same httpOnly cookie as the HTTP API, so there is no
 * separate token to manage. Two things here are deliberate rather than
 * incidental:
 *
 *  - `connected` is surfaced so a silently dead socket becomes visible. A
 *    wrong path or a proxy without websocket upgrade produces "notifications
 *    just never arrive", which is invisible in development if you reload often.
 *  - On reconnect, the affected queries are invalidated rather than trusted.
 *    Anything that happened while the socket was down was never pushed, and
 *    without a backfill the UI stays quietly stale — a gap the previous
 *    realtime setup had and never closed.
 */
export function SocketProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const client = useQueryClient();
  const [connected, setConnected] = useState(false);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    if (!user) {
      socketRef.current?.close();
      socketRef.current = null;
      setConnected(false);
      return;
    }

    const socket = io({ path: '/socket.io', withCredentials: true, transports: ['websocket', 'polling'] });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      // Backfill whatever was missed while disconnected.
      void client.invalidateQueries({ queryKey: qk.notifications.all });
      void client.invalidateQueries({ queryKey: qk.chat.all });
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', () => setConnected(false));

    socket.on('notification:new', () => {
      void client.invalidateQueries({ queryKey: qk.notifications.all });
    });

    socket.on('chat:message', (message: { threadId?: string }) => {
      if (message?.threadId) {
        void client.invalidateQueries({ queryKey: qk.chat.messages(message.threadId) });
      }
    });

    return () => {
      socket.close();
      socketRef.current = null;
      setConnected(false);
    };
  }, [user, client]);

  // While the socket is down, poll at a low rate so the app degrades rather
  // than silently stops updating.
  useEffect(() => {
    if (connected || !user) return;
    const timer = setInterval(() => {
      void client.invalidateQueries({ queryKey: qk.notifications.all });
    }, DEGRADED_POLL_MS);
    return () => clearInterval(timer);
  }, [connected, user, client]);

  const value = useMemo<SocketContextValue>(
    () => ({
      socket: socketRef.current,
      connected,
      subscribeThread: (threadId: string) => {
        socketRef.current?.emit('subscribe:thread', { threadId });
      },
      unsubscribeThread: (threadId: string) => {
        socketRef.current?.emit('unsubscribe:thread', { threadId });
      },
    }),
    [connected],
  );

  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
}

export function useSocket(): SocketContextValue {
  const ctx = useContext(SocketContext);
  if (!ctx) throw new Error('useSocket must be used inside a SocketProvider');
  return ctx;
}
