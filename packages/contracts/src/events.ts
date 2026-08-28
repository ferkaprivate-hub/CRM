import type { ChatMessageDto, NotificationDto } from './resources';

/**
 * Socket.io event names and payloads.
 *
 * Names are declared once as constants so a typo cannot make the server emit
 * into a void the client never listens on — the failure mode of a mismatched
 * realtime channel is silence, which is invisible until someone notices their
 * notifications stopped arriving.
 */

export const SOCKET_PATH = '/socket.io';

/** Server -> client. */
export const SERVER_EVENTS = {
  notificationCreated: 'notification:created',
  chatMessageCreated: 'chat:message',
  chatThreadUpdated: 'chat:thread',
} as const;

/** Client -> server. */
export const CLIENT_EVENTS = {
  subscribeThread: 'subscribe:thread',
  unsubscribeThread: 'unsubscribe:thread',
} as const;

export interface ServerToClientEvents {
  [SERVER_EVENTS.notificationCreated]: (payload: NotificationDto) => void;
  [SERVER_EVENTS.chatMessageCreated]: (payload: ChatMessageDto) => void;
  [SERVER_EVENTS.chatThreadUpdated]: (payload: { threadId: string; lastMessageAt: string }) => void;
}

export interface ClientToServerEvents {
  /** Joining a thread room is authorized server-side; asking is not enough. */
  [CLIENT_EVENTS.subscribeThread]: (payload: { threadId: string }) => void;
  [CLIENT_EVENTS.unsubscribeThread]: (payload: { threadId: string }) => void;
}

/** Room naming, shared so both sides derive the same string. */
export const rooms = {
  user: (actorId: string) => `user:${actorId}`,
  thread: (threadId: string) => `thread:${threadId}`,
} as const;
