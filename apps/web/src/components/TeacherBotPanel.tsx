import { useState } from 'react';
import { Send } from 'lucide-react';
import type { DirectorBotCodeDto } from '@edu/contracts';
import { teacherBotApi } from '@/api/resources';
import { ApiError } from '@/api/http';
import { StartBotNote } from '@/components/StartBotNote';
import { Button, Spinner } from '@/components/ui';
import { useRefresh, useTeacherBot } from '@/queries/hooks';
import { TEACHER_BOT_KEYS } from '@/queries/keys';
import { useI18n } from '@/i18n';
import { ask, notify } from '@/lib/feedback';
import { formatDateTime } from '@/lib/format';

/**
 * A course centre teacher's Telegram, in their profile window (the owner's
 * decisions of 2026-12-12): a one-time code that links it to the attendance
 * bot, where the reminders then come, and "Disconnect". The reminders reach
 * the EduWay bell either way — the only place while no bot does attendance, or
 * until an account linked through another bot starts this one (`reconnect`).
 * The director's own link is `DirectorBotPanel`.
 */
export function TeacherBotPanel() {
  const { t } = useI18n();
  const tb = t.profile.teacherBot;
  const [code, setCode] = useState<DirectorBotCodeDto | null>(null);
  // The bot was opened to press Start in it: watch for that too.
  const [opened, setOpened] = useState(false);
  const waiting = code !== null && new Date(code.expiresAt).getTime() > Date.now();
  const { data, isLoading } = useTeacherBot(true, waiting || opened);
  const refresh = useRefresh(TEACHER_BOT_KEYS);
  const [busy, setBusy] = useState(false);
  // Which account was linked when the code was issued: once that changes, the
  // code has done its job and disappears (compared as the server wrote it).
  const [linkedBefore, setLinkedBefore] = useState<string | null>(null);

  if (isLoading || !data) return <Spinner />;
  const usedUp = data.linked !== null && data.linked.linkedAt !== linkedBefore;
  const shownCode = code && !usedUp ? code : null;

  const getCode = async () => {
    setBusy(true);
    try {
      setLinkedBefore(data.linked?.linkedAt ?? null);
      setCode(await teacherBotApi.code());
    } catch (err) {
      notify.error(err instanceof ApiError ? err.message : t.profile.bot.failed);
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    if (!(await ask({ message: tb.confirmDisconnect, action: 'remove' }))) return;
    await teacherBotApi.disconnect();
    setCode(null);
    await refresh();
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500">{tb.intro}</p>

      {data.linked ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
          <span>
            {t.profile.bot.linked(data.linked.username ? `@${data.linked.username}` : (data.linked.name ?? 'Telegram'))}
            <span className="block text-xs text-emerald-700">{t.profile.bot.linkedSince(formatDateTime(data.linked.linkedAt))}</span>
          </span>
          <Button size="sm" variant="secondary" onClick={disconnect}>{t.profile.bot.disconnect}</Button>
        </div>
      ) : (
        <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">{data.botUsername ? tb.notLinked : tb.off}</p>
      )}
      {data.linked && !data.botUsername && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">{tb.off}</p>}
      {data.reconnect && data.botUsername && (
        <StartBotNote username={data.botUsername} onOpen={() => setOpened(true)}>
          {tb.reconnect(`@${data.botUsername}`)}
        </StartBotNote>
      )}

      {shownCode ? (
        <div className="space-y-2 rounded-lg border border-sky-200 bg-sky-50 p-3">
          <p className="text-center font-mono text-2xl font-semibold tracking-[0.3em] text-slate-900">{shownCode.code}</p>
          <p className="text-center text-xs text-slate-600">
            {waiting ? t.profile.bot.codeHint(formatDateTime(shownCode.expiresAt)) : t.profile.bot.codeExpired}
          </p>
          <div className="flex justify-center">
            <a
              href={shownCode.link}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700"
            >
              <Send size={16} /> {t.profile.bot.openBot} — @{data.botUsername}
            </a>
          </div>
        </div>
      ) : null}

      {data.botUsername && (
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" onClick={getCode} disabled={busy}>
            {data.linked || shownCode ? t.profile.bot.newCode : t.profile.bot.connect}
          </Button>
          {data.linked && <span className="text-xs text-slate-500">{t.profile.bot.relinkHint}</span>}
        </div>
      )}
    </div>
  );
}
