import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Copy, HelpCircle, Info, X } from 'lucide-react';
import { ApiError } from '@/api/http';
import { Button } from '@/components/ui';
import { useCloseOnBack } from '@/lib/backStack';
import { useI18n } from '@/i18n';
import {
  answerAsk,
  closeCopy,
  getFeedback,
  notify,
  subscribeFeedback,
  type AskAction,
  type Toast,
} from '@/lib/feedback';

/**
 * Draws `lib/feedback`: the popups in the top right, the confirmation card and
 * the copy box. Mounted once, inside the i18n provider, so every message is in
 * the reader's language. Above every modal: a confirmation is often asked from
 * inside one.
 */
export function FeedbackHost() {
  const state = useSyncExternalStore(subscribeFeedback, getFeedback, getFeedback);

  // A refusal no screen caught (a delete with no try/catch, say) used to vanish
  // into the console. It is the server's own message, in the reader's language,
  // so it is shown. Signing out is not news, so 401 stays quiet.
  useEffect(() => {
    const onRejection = (event: PromiseRejectionEvent) => {
      if (event.reason instanceof ApiError && event.reason.status !== 401) {
        notify.error(event.reason.message);
        event.preventDefault();
      }
    };
    window.addEventListener('unhandledrejection', onRejection);
    return () => window.removeEventListener('unhandledrejection', onRejection);
  }, []);
  return (
    <>
      <Toasts toasts={state.toasts} />
      {state.ask && <AskCard key={state.ask.message} />}
      {state.copy && <CopyBox title={state.copy.title} text={state.copy.text} />}
    </>
  );
}

function Toasts({ toasts }: { toasts: Toast[] }) {
  const { t } = useI18n();
  if (toasts.length === 0) return null;
  return (
    <div className="pointer-events-none fixed inset-x-4 top-[calc(1rem_+_var(--safe-top))] z-[70] flex flex-col items-stretch gap-2 sm:left-auto sm:right-4 sm:items-end">
      {toasts.map((toast) => {
        const text = toast.key ? t.feedback.done[toast.key] : toast.text;
        const Icon = toast.kind === 'success' ? CheckCircle2 : toast.kind === 'error' ? AlertCircle : Info;
        const tone = toast.kind === 'success' ? 'text-emerald-600' : toast.kind === 'error' ? 'text-rose-600' : 'text-sky-600';
        return (
          <div
            key={toast.id}
            role={toast.kind === 'error' ? 'alert' : 'status'}
            className="pointer-events-auto flex w-full items-start gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-lg sm:w-80"
          >
            <Icon size={20} className={`mt-0.5 shrink-0 ${tone}`} />
            <p className="min-w-0 flex-1 text-sm font-medium text-slate-800">{text}</p>
            <button
              type="button"
              onClick={() => notify.dismiss(toast.id)}
              aria-label={t.common.close}
              className="shrink-0 rounded-md p-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
            >
              <X size={16} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

const RED: AskAction[] = ['delete', 'remove', 'disable'];

function AskCard() {
  const { t } = useI18n();
  const request = getFeedback().ask;
  const action = request?.action ?? 'confirm';
  const danger = RED.includes(action);
  useCloseOnBack(true, () => answerAsk(false));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        answerAsk(false);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  if (!request) return null;
  const label =
    request.confirmLabel ??
    (action === 'delete'
      ? t.common.delete
      : action === 'remove'
        ? t.feedback.remove
        : action === 'disable'
          ? t.feedback.disable
          : t.feedback.confirm);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => answerAsk(false)} />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="ask-message"
        // A confirmation that has a lot to say gets more room, and scrolls on a phone.
        className={`relative max-h-[95vh] w-full overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl ${
          (request.detail?.length ?? 0) > 200 ? 'max-w-lg' : 'max-w-sm'
        }`}
      >
        <div className="flex items-start gap-4">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
              danger ? 'bg-rose-100 text-rose-600' : 'bg-sky-100 text-sky-600'
            }`}
          >
            {danger ? <AlertTriangle size={20} /> : <HelpCircle size={20} />}
          </div>
          <div className="min-w-0 pt-1">
            <p id="ask-message" className="text-base font-semibold text-slate-900">
              {request.message}
            </p>
            {request.detail && <p className="mt-1 whitespace-pre-line break-words text-sm text-slate-500">{request.detail}</p>}
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-3">
          {/* A red action starts on "cancel", so a stray Enter does not delete. */}
          <Button type="button" variant="secondary" autoFocus={danger} onClick={() => answerAsk(false)}>
            {t.common.cancel}
          </Button>
          <Button type="button" variant={danger ? 'danger' : 'primary'} autoFocus={!danger} onClick={() => answerAsk(true)}>
            {label}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** When the browser refuses the clipboard: the text, selected, to copy by hand. */
function CopyBox({ title, text }: { title: string; text: string }) {
  const { t } = useI18n();
  const field = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState(false);
  useCloseOnBack(true, closeCopy);

  useEffect(() => {
    field.current?.focus();
    field.current?.select();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeCopy();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const copyAgain = async () => {
    field.current?.select();
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      // Still refused: the text is selected, so Ctrl+C copies it.
      setCopied(document.execCommand?.('copy') ?? false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={closeCopy} />
      <div role="dialog" aria-modal="true" aria-label={title} className="relative w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
        <p className="text-base font-semibold text-slate-900">{title}</p>
        <p className="mt-1 text-sm text-slate-500">{t.feedback.copyHint}</p>
        <textarea
          ref={field}
          readOnly
          value={text}
          rows={Math.min(6, Math.max(2, Math.ceil(text.length / 48)))}
          className="mt-3 w-full resize-none rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-sm text-slate-800"
        />
        <div className="mt-4 flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={closeCopy}>
            {t.common.close}
          </Button>
          <Button type="button" onClick={copyAgain}>
            <Copy size={16} /> {copied ? t.feedback.copied : t.feedback.copy}
          </Button>
        </div>
      </div>
    </div>
  );
}
