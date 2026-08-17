import { useEffect, useRef, useState } from 'react';
import { MessageCircle, X, Send, Loader2, Headphones } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';

interface ChatMessage {
  id: string;
  sender: 'visitor' | 'staff' | 'bot';
  text: string;
  created_at: string;
}

const THREAD_KEY = 'support_thread_id';
const LAST_READ_KEY = 'support_last_read_at';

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
}

export function ChatWidget({ open: controlledOpen, onOpenChange }: ChatWidgetProps) {
  const { profile, organization, isAdmin } = useAuth();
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

  const context: ChatContext = {
    userId: profile?.id ?? '',
    userName: profile?.full_name ?? 'Admin',
    orgName: organization?.name ?? 'Platform Admin',
    orgType: organization?.type ?? 'platform_admin',
    role: profile?.role ?? 'admin',
  };

  useEffect(() => {
    const stored = localStorage.getItem(THREAD_KEY);
    if (stored) {
      setThreadId(stored);
      loadMessages(stored);
    }
  }, []);

  useEffect(() => {
    if (!threadId) return;
    const channel = supabase
      .channel(`chat:${threadId}`)
      .on('postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'chat_messages', filter: `thread_id=eq.${threadId}` },
        (payload) => {
          const msg = payload.new as ChatMessage;
          setMessages(prev => prev.some(m => m.id === msg.id) ? prev : [...prev, msg]);
          if (msg.sender === 'staff' && !open) {
            setUnreadCount(c => c + 1);
          }
        },
      )
      .on('postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'chat_threads', filter: `id=eq.${threadId}` },
        (payload) => {
          if (payload.new.status === 'closed') {
            setMessages(prev => [...prev, { id: 'closed', sender: 'bot', text: 'This chat has been closed by support.', created_at: new Date().toISOString() }]);
          }
        },
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [threadId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const loadMessages = async (tId: string) => {
    setLoading(true);
    const { data } = await supabase
      .from('chat_messages')
      .select('id, sender, text, created_at')
      .eq('thread_id', tId)
      .order('created_at', { ascending: true });
    if (data) setMessages(data);

    const lastRead = localStorage.getItem(LAST_READ_KEY);
    if (data) {
      const count = data.filter(m => m.sender === 'staff' && (!lastRead || m.created_at > lastRead)).length;
      setUnreadCount(count);
    }
    setLoading(false);
  };

  const startChat = async () => {
    const text = input.trim();
    if (!text || loading) return;

    setInput('');
    setLoading(true);
    try {
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/telegram-chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_thread',
          visitorId: context.userId,
          visitorName: context.userName,
          orgName: context.orgName,
          orgType: context.orgType,
          userRole: context.role,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.thread?.id) throw new Error('Failed to start chat');

      const newThreadId = data.thread.id as string;
      setThreadId(newThreadId);
      localStorage.setItem(THREAD_KEY, newThreadId);
      setMessages([{ id: `temp-${Date.now()}`, sender: 'visitor', text, created_at: new Date().toISOString() }]);

      const messageRes = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/telegram-chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send_message', threadId: newThreadId, text }),
      });
      if (!messageRes.ok) throw new Error('Failed to send message');
    } catch {
      setInput(text);
      setMessages([{ id: 'err', sender: 'bot', text: 'Failed to send. Please try again.', created_at: new Date().toISOString() }]);
    }
    setLoading(false);
  };

  const sendMessage = async () => {
    if (!input.trim() || !threadId || sending) return;
    const text = input.trim();
    setInput('');
    setSending(true);

    const tempMsg: ChatMessage = { id: `temp-${Date.now()}`, sender: 'visitor', text, created_at: new Date().toISOString() };
    setMessages(prev => [...prev, tempMsg]);

    try {
      await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/telegram-chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send_message', threadId, text }),
      });
    } catch {
      setMessages(prev => [...prev, { id: `err-${Date.now()}`, sender: 'bot', text: 'Failed to send. Please try again.', created_at: new Date().toISOString() }]);
    }
    setSending(false);
  };

  const markAsRead = () => {
    const now = new Date().toISOString();
    localStorage.setItem(LAST_READ_KEY, now);
    setUnreadCount(0);
  };

  const handleOpen = () => {
    setOpen(true);
    markAsRead();
  };

  const handleClose = () => {
    setOpen(false);
  };

  const hasThread = !!threadId;

  return (
    <>
      {/* Floating button */}
      {!open && (
        <button
          onClick={handleOpen}
          className="fixed bottom-6 right-6 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-sky-600 text-white shadow-lg shadow-sky-600/30 transition hover:scale-105 hover:bg-sky-700"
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
        <div className="fixed bottom-6 right-6 z-40 flex h-[520px] w-[360px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
          {/* Header */}
          <div className="flex items-center justify-between bg-sky-600 px-4 py-3 text-white">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20">
                <Headphones size={18} />
              </div>
              <div>
                <p className="text-sm font-semibold">Support Chat</p>
                <p className="text-xs text-sky-100">We typically reply quickly</p>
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
                  <p className="font-medium text-slate-900">Tell us what you need help with.</p>
                  <p className="mt-1">Your account details will be sent automatically.</p>
                </div>
                <div className="rounded-2xl border border-slate-300 bg-white p-2 shadow-sm focus-within:border-sky-500 focus-within:ring-1 focus-within:ring-sky-500">
                  <textarea
                    autoFocus
                    rows={4}
                    placeholder="Type your message..."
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
                      aria-label="Send message"
                    >
                      {loading ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                    </button>
                  </div>
                </div>
                <p className="mt-2 text-center text-[11px] text-slate-400">Press Enter to send. Use Shift + Enter for a new line.</p>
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
                      placeholder="Describe your problem..."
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
