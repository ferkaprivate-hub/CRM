import { useEffect, useRef, useState } from 'react';
import { MessageCircle, X, Send, Loader2, Headphones } from 'lucide-react';
import { chatApi } from '@/api/resources';
import { ApiError } from '@/api/http';
import { useSocket } from '@/lib/socket';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/i18n';
import { useCloseOnBack } from '@/lib/backStack';

interface ChatMessage {
  id: string;
  sender: 'visitor' | 'staff' | 'bot';
  text: string;
  createdAt: string;
}

/**
 * Add a message the server has confirmed, replacing the placeholder we drew
 * for it when it was sent.
 *
 * Without this a sent message appeared twice: once as the optimistic copy and
 * once as the real one pushed over the socket — which only began happening
 * when the socket started working. The two have different ids, so matching
 * the placeholder by sender and text is the only way to know they are one.
 *
 * A reply that support has edited comes again under its own id, with the new text.
 */
function settle(list: ChatMessage[], real: ChatMessage): ChatMessage[] {
  const known = list.find((m) => m.id === real.id);
  if (known) return known.text === real.text ? list : list.map((m) => (m === known ? real : m));
  if (real.sender === 'visitor') {
    const i = list.findIndex((m) => m.id.startsWith('temp-') && m.text === real.text);
    if (i !== -1) return [...list.slice(0, i), real, ...list.slice(i + 1)];
  }
  return [...list, real];
}

/**
 * Storage keys are per account. They used to be one key per browser, so the
 * next person to sign in on the same machine inherited the previous person's
 * conversation — and the server, which then let the platform owner open any
 * thread, happily showed it. The old shared keys are removed on sight.
 */
const LEGACY_THREAD_KEY = 'support_thread_id';
const LEGACY_LAST_READ_KEY = 'support_last_read_at';
const storageKeys = (actorType: string | undefined, id: string | undefined) => {
  const who = `${actorType ?? 'visitor'}:${id ?? 'anon'}`;
  return { thread: `support_thread_id:${who}`, lastRead: `support_last_read_at:${who}` };
};

interface ChatContext {
  userId: string;
  userName: string;
  orgName: string;
  orgType: string;
  role: string;
}

interface ChatWidgetProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /**
   * The round button in the corner, below the `lg` breakpoint. On a phone it
   * sat on top of whatever was under it (a group's "Manage schedules", a
   * row's delete), so a screen with its own way in (the panel's phone menu)
   * turns it off there and opens the chat itself.
   */
  buttonOnPhones?: boolean;
  /** Messages from support not yet seen, for a screen showing them elsewhere. */
  onUnreadChange?: (count: number) => void;
}

export function ChatWidget({ open: controlledOpen, onOpenChange, buttonOnPhones = true, onUnreadChange }: ChatWidgetProps) {
  const { user: profile, organization } = useAuth();
  const { t } = useI18n();
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = (v: boolean) => {
    if (onOpenChange) onOpenChange(v);
    else setInternalOpen(v);
  };
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(false);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  /** Every message that has arrived, so an edited reply is not counted as another one. */
  const arrived = useRef(new Set<string>());
  const { thread: threadKey, lastRead: lastReadKey } = storageKeys(profile?.actorType, profile?.id);

  const context: ChatContext = {
    userId: profile?.id ?? '',
    userName: profile?.fullName ?? 'Admin',
    orgName: organization?.name ?? 'Platform Admin',
    orgType: organization?.type ?? 'platform_admin',
    role: profile?.actorType === 'admin' ? 'Platform admin' : 'Organization user',
  };

  /**
   * Restore the conversation from the server, not just from this browser.
   *
   * The id was remembered in `localStorage` alone, so the same person on a
   * second device — or after clearing site data — met an empty chat while
   * their conversation sat on the server untouched. The stored id is still
   * used first because it needs no request; the server is the fallback that
   * makes the history follow the person rather than the browser.
   */
  useEffect(() => {
    let cancelled = false;
    // A different account in the same tab starts from nothing, never from
    // whatever the last one had open.
    setThreadId(null);
    setMessages([]);
    setUnreadCount(0);
    localStorage.removeItem(LEGACY_THREAD_KEY);
    localStorage.removeItem(LEGACY_LAST_READ_KEY);
    void (async () => {
      const stored = localStorage.getItem(threadKey);
      if (stored) {
        setThreadId(stored);
        if (await loadMessages(stored)) return;
        // Stored but unreachable: drop it and ask the server instead.
        if (cancelled) return;
        forgetThread();
      }
      try {
        const thread = (await chatApi.mine()) as { id?: string } | null;
        if (cancelled || !thread?.id) return;
        setThreadId(thread.id);
        localStorage.setItem(threadKey, thread.id);
        await loadMessages(thread.id);
      } catch {
        // No conversation yet, or signed out — the empty prompt is correct.
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-run per account, nothing else
  }, [threadKey]);

  const { socket, subscribeThread, unsubscribeThread } = useSocket();

  useEffect(() => {
    if (!threadId || !socket) return;
    // Joining is server-checked: the gateway verifies the caller owns the
    // thread before adding them to the room.
    subscribeThread(threadId);

    const onMessage = (msg: ChatMessage & { threadId?: string }) => {
      if (msg.threadId && msg.threadId !== threadId) return;
      setMessages((prev) => settle(prev, msg));
      if (msg.sender === 'staff' && !open && !arrived.current.has(msg.id)) setUnreadCount((c) => c + 1);
      arrived.current.add(msg.id);
    };

    socket.on('chat:message', onMessage);
    return () => {
      socket.off('chat:message', onMessage);
      unsubscribeThread(threadId);
    };
  }, [threadId, socket, open, subscribeThread, unsubscribeThread]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  /**
   * Load a conversation. Returns false when the thread is gone.
   *
   * The `finally` is the whole point: this used to clear `loading` only on
   * the happy path, so a thread id left in `localStorage` that no longer
   * resolved — a deleted thread, or one belonging to an account somebody
   * since signed out of — threw here and left the widget spinning for ever,
   * with every send going to the same dead thread.
   */
  const loadMessages = async (tId: string): Promise<boolean> => {
    setLoading(true);
    try {
      const data = (await chatApi.messages(tId)) as unknown as ChatMessage[];
      setMessages(data);
      data.forEach((m) => arrived.current.add(m.id));

      const lastRead = localStorage.getItem(lastReadKey);
      setUnreadCount(
        data.filter((m) => m.sender === 'staff' && (!lastRead || m.createdAt > lastRead)).length,
      );
      return true;
    } catch {
      return false;
    } finally {
      setLoading(false);
    }
  };

  /** Forget a thread this browser can no longer reach, so a new one can start. */
  const forgetThread = () => {
    localStorage.removeItem(threadKey);
    setThreadId(null);
    setMessages([]);
  };

  const startChat = async () => {
    const text = input.trim();
    if (!text || loading) return;

    setInput('');
    setLoading(true);
    try {
      const thread = await chatApi.openThread({
        visitorId: context.userId,
        visitorName: context.userName,
        userRole: context.role,
      });
      const newThreadId = thread.id as string;
      setThreadId(newThreadId);
      localStorage.setItem(threadKey, newThreadId);
      setMessages([{ id: `temp-${Date.now()}`, sender: 'visitor', text, createdAt: new Date().toISOString() }]);

      const saved = (await chatApi.send(newThreadId, text)) as unknown as ChatMessage;
      setMessages((prev) => settle(prev, saved));
    } catch {
      setInput(text);
      setMessages([{ id: 'err', sender: 'bot', text: t.chat.sendFailed, createdAt: new Date().toISOString() }]);
    }
    setLoading(false);
  };

  const sendMessage = async () => {
    if (!input.trim() || !threadId || sending) return;
    const text = input.trim();
    setInput('');
    setSending(true);

    const tempMsg: ChatMessage = { id: `temp-${Date.now()}`, sender: 'visitor', text, createdAt: new Date().toISOString() };
    setMessages(prev => [...prev, tempMsg]);

    try {
      const saved = (await chatApi.send(threadId, text)) as unknown as ChatMessage;
      setMessages((prev) => settle(prev, saved));
    } catch (err) {
      // A thread that no longer exists, or is no longer ours, would fail
      // every retry. Forget it so the next message opens a fresh one rather
      // than failing for ever against the same dead id.
      if (err instanceof ApiError && (err.status === 404 || err.status === 403)) {
        forgetThread();
        setInput(text);
      } else {
        setMessages(prev => [...prev, { id: `err-${Date.now()}`, sender: 'bot', text: t.chat.sendFailed, createdAt: new Date().toISOString() }]);
      }
    }
    setSending(false);
  };

  const markAsRead = () => {
    const now = new Date().toISOString();
    localStorage.setItem(lastReadKey, now);
    setUnreadCount(0);
  };

  const handleOpen = () => {
    setOpen(true);
    markAsRead();
  };

  // Opened from elsewhere (the phone menu, a notification): read all the same.
  useEffect(() => {
    if (open) markAsRead();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on opening, nothing else
  }, [open]);

  useEffect(() => {
    onUnreadChange?.(unreadCount);
  }, [unreadCount, onUnreadChange]);

  // Telegram's Back button closes the panel first.
  useCloseOnBack(open, () => setOpen(false));

  const hasThread = !!threadId;

  return (
    <>
      {/* Floating button */}
      {!open && (
        <button
          onClick={handleOpen}
          aria-label={t.chat.title}
          title={t.chat.title}
          className={`fixed bottom-[calc(1.5rem_+_var(--safe-bottom))] right-6 z-40 h-14 w-14 items-center justify-center rounded-full bg-sky-600 text-white shadow-lg shadow-sky-600/30 transition hover:scale-105 hover:bg-sky-700 ${buttonOnPhones ? 'flex' : 'hidden lg:flex'}`}
        >
          <MessageCircle size={26} />
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 flex h-4 w-4">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
              <span className="relative inline-flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[9px] font-bold text-white">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            </span>
          )}
        </button>
      )}

      {/* Chat panel */}
      {open && (
        <div className="fixed bottom-[calc(1rem_+_var(--safe-bottom))] right-4 z-40 flex h-[520px] max-h-[calc(100dvh_-_2rem_-_var(--safe-top)_-_var(--safe-bottom))] w-[360px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:bottom-[calc(1.5rem_+_var(--safe-bottom))] sm:right-6">
          {/* Header */}
          <div className="flex items-center justify-between bg-sky-600 px-4 py-3 text-white">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20">
                <Headphones size={18} />
              </div>
              <div>
                <p className="text-sm font-semibold">{t.chat.title}</p>
                <p className="text-xs text-sky-100">{t.chat.subtitle}</p>
              </div>
            </div>
            <button onClick={() => { setOpen(false); }} className="rounded-lg p-1.5 transition hover:bg-white/10">
              <X size={18} />
            </button>
          </div>

          {/* Body */}
          <div className="flex flex-1 flex-col overflow-hidden">
            {!hasThread ? (
              <div className="flex flex-1 flex-col justify-end bg-slate-50 p-4">
                <div className="mb-3 rounded-xl border border-sky-100 bg-white p-3 text-xs text-slate-600">
                  <p className="font-medium text-slate-900">{t.chat.introTitle}</p>
                  <p className="mt-1">{t.chat.introBody}</p>
                </div>
                <div className="rounded-2xl border border-slate-300 bg-white p-2 shadow-sm focus-within:border-sky-500 focus-within:ring-1 focus-within:ring-sky-500">
                  <textarea
                    autoFocus
                    rows={4}
                    placeholder={t.chat.placeholder}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); startChat(); } }}
                    className="w-full resize-none bg-transparent px-2 py-1 text-sm text-slate-900 placeholder-slate-400 focus:outline-none"
                  />
                  <div className="flex justify-end">
                    <button
                      onClick={startChat}
                      disabled={loading || !input.trim()}
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-sky-600 text-white transition hover:bg-sky-700 disabled:opacity-50"
                      aria-label={t.chat.send}
                    >
                      {loading ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                    </button>
                  </div>
                </div>
                <p className="mt-2 text-center text-[11px] text-slate-400">{t.chat.hint}</p>
              </div>
            ) : (
              <>
                {/* Messages */}
                <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50 p-4">
                  {loading && (
                    <div className="flex justify-center py-8">
                      <Loader2 size={20} className="animate-spin text-slate-400" />
                    </div>
                  )}
                  {messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex ${msg.sender === 'visitor' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[80%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-sm ${
                          msg.sender === 'visitor'
                            ? 'rounded-br-md bg-sky-600 text-white'
                            : msg.sender === 'bot'
                            ? 'rounded-bl-md bg-slate-200 text-slate-700'
                            : 'rounded-bl-md bg-white text-slate-800 ring-1 ring-slate-200'
                        }`}
                      >
                        {msg.text}
                      </div>
                    </div>
                  ))}
                  <div ref={messagesEndRef} />
                </div>

                {/* Input */}
                <div className="border-t border-slate-100 p-3">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder={t.chat.replyPlaceholder}
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') sendMessage(); }}
                      className="flex-1 rounded-full border border-slate-300 px-4 py-2 text-sm text-slate-900 placeholder-slate-400 transition focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                    />
                    <button
                      onClick={sendMessage}
                      disabled={sending || !input.trim()}
                      className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-sky-600 text-white transition hover:bg-sky-700 disabled:opacity-50"
                    >
                      {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
