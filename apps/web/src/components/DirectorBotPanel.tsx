import { useState } from 'react';
import { Send } from 'lucide-react';
import type { DirectorBotCodeDto } from '@edu/contracts';
import { directorBotApi } from '@/api/resources';
import { ApiError } from '@/api/http';
import { StartBotNote } from '@/components/StartBotNote';
import { Button, Spinner } from '@/components/ui';
import { useDirectorBot, useRefresh } from '@/queries/hooks';
import { DIRECTOR_BOT_KEYS } from '@/queries/keys';
import { useI18n } from '@/i18n';
import { ask, notify } from '@/lib/feedback';
import { formatDateTime } from '@/lib/format';

/**
 * A course centre director's control of the debtors bot, in their profile
 * window (the owner's decisions of 2026-11-27): a one-time code that links
 * their Telegram, the account in control and "Disconnect", and the centre's
 * sending time with the switch for the automatic lists. The same time and
 * switch are in the bot; whichever was changed last applies. When the
 * centre's bots change, a linked account has to start the new one before it
 * can write to it: `reconnect` names each.
 */
export function DirectorBotPanel() {
  const { t } = useI18n();
  const tb = t.profile.bot;
  const [code, setCode] = useState<DirectorBotCodeDto | null>(null);
  // A bot was opened to press Start in it: watch for that too.
  const [opened, setOpened] = useState(false);
  const waiting = code !== null && new Date(code.expiresAt).getTime() > Date.now();
  const { data, isLoading } = useDirectorBot(true, waiting || opened);
  const refresh = useRefresh(DIRECTOR_BOT_KEYS);
  const [time, setTime] = useState<string | null>(null);
  const [auto, setAuto] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  // Which account was linked when the code was issued: once that changes, the
  // code has done its job and disappears. Compared as the server wrote it, so
  // a wrong clock on this computer cannot matter.
  const [linkedBefore, setLinkedBefore] = useState<string | null>(null);

  if (isLoading || !data) return <Spinner />;
  const usedUp = data.linked !== null && data.linked.linkedAt !== linkedBefore;
  const shownCode = code && !usedUp ? code : null;

  const getCode = async () => {
    setBusy(true);
    try {
      setLinkedBefore(data.linked?.linkedAt ?? null);
      setCode(await directorBotApi.code());
    } catch (err) {
      notify.error(err instanceof ApiError ? err.message : tb.failed);
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    if (!(await ask({ message: tb.confirmDisconnect, action: 'remove' }))) return;
    await directorBotApi.disconnect();
    setCode(null);
    await refresh();
  };

  const save = async () => {
    setBusy(true);
    try {
      await directorBotApi.update({ time: time ?? data.time, auto: auto ?? data.auto });
      setTime(null);
      setAuto(null);
      await refresh();
    } catch (err) {
      notify.error(err instanceof ApiError ? err.message : tb.failed);
    } finally {
      setBusy(false);
    }
  };

  const changed = (time !== null && time !== data.time) || (auto !== null && auto !== data.auto);

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500">{tb.intro}</p>

      {data.linked ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
          <span>
            {tb.linked(data.linked.username ? `@${data.linked.username}` : (data.linked.name ?? 'Telegram'))}
            <span className="block text-xs text-emerald-700">{tb.linkedSince(formatDateTime(data.linked.linkedAt))}</span>
          </span>
          <Button size="sm" variant="secondary" onClick={disconnect}>{tb.disconnect}</Button>
        </div>
      ) : (
        <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">{tb.notLinked}</p>
      )}

      {data.reconnect.map((bot) => (
        <StartBotNote key={bot.username} username={bot.username} onOpen={() => setOpened(true)}>
          {tb.reconnect(bot.functions.map((fn) => tb.functions[fn]).join(', '), `@${bot.username}`)}
        </StartBotNote>
      ))}

      {shownCode ? (
        <div className="space-y-2 rounded-lg border border-sky-200 bg-sky-50 p-3">
          <p className="text-center font-mono text-2xl font-semibold tracking-[0.3em] text-slate-900">{shownCode.code}</p>
          <p className="text-center text-xs text-slate-600">
            {waiting ? tb.codeHint(formatDateTime(shownCode.expiresAt)) : tb.codeExpired}
          </p>
          <div className="flex justify-center">
            <a
              href={shownCode.link}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700"
            >
              <Send size={16} /> {tb.openBot} — @{data.botUsername}
            </a>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" onClick={getCode} disabled={busy}>
          {data.linked || shownCode ? tb.newCode : tb.connect}
        </Button>
        {data.linked && <span className="text-xs text-slate-500">{tb.relinkHint}</span>}
      </div>

      <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2">
        <div>
          <label className="mb-1.5 block text-sm font-medium text-slate-700">{tb.timeLabel}</label>
          <input
            type="time"
            value={time ?? data.time}
            onChange={(e) => setTime(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
          />
        </div>
        <label className="flex items-center gap-2 self-end pb-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={auto ?? data.auto}
            onChange={(e) => setAuto(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
          />
          {tb.autoLabel}
        </label>
      </div>
      <div className="flex justify-end">
        <Button size="sm" onClick={save} disabled={busy || !changed}>
          {busy ? t.common.saving : t.common.save}
        </Button>
      </div>
    </div>
  );
}
