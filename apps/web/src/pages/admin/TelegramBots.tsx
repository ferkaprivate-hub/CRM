import { type FormEvent, useState } from 'react';
import { AppWindow, Bot, CalendarCheck, MessageCircle, Plus, UserPlus, Wallet, type LucideIcon } from 'lucide-react';
import {
  TELEGRAM_FUNCTIONS,
  TELEGRAM_GROUP_FUNCTIONS,
  TELEGRAM_RECEIVING_FUNCTIONS,
  TELEGRAM_TOKEN_PATTERN,
  type TelegramBotDto,
  type TelegramBotsDto,
  type TelegramConfirmation,
  type TelegramFunction,
  type TelegramGroupFunction,
  type TelegramSwitchResultDto,
  type TelegramSwitchWarningDto,
} from '@edu/contracts';
import { adminApi } from '@/api/resources';
import { ApiError } from '@/api/http';
import { Button, EmptyState, Input, Spinner, Switch } from '@/components/ui';
import { useRefresh, useTelegramBots } from '@/queries/hooks';
import { TELEGRAM_KEYS } from '@/queries/keys';
import { useI18n } from '@/i18n';
import { ask, notify } from '@/lib/feedback';

const ICONS: Record<TelegramFunction, LucideIcon> = {
  support: MessageCircle,
  leads: UserPlus,
  debtors: Wallet,
  attendance: CalendarCheck,
  miniapp: AppWindow,
};

const isGroupFunction = (fn: TelegramFunction): fn is TelegramGroupFunction =>
  (TELEGRAM_GROUP_FUNCTIONS as readonly TelegramFunction[]).includes(fn);

const siteOf = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

/**
 * The platform's Telegram bots (the owner's design of 2026-12-12): a bot is
 * added once, by its token, and switches say what it is for. A function runs
 * on one bot at a time, so switching it on in another card moves it. Owner
 * only — the server refuses everyone else. A token is write-only: it is sent,
 * checked by Telegram and kept encrypted, and only the bot's @name comes back.
 *
 * Anything a switch would take from somebody — a function from another bot, a
 * bot from another site, reminders from teachers who have not started this one
 * — comes back from the server as a warning first (`confirmed`).
 */
export function TelegramBotsTab() {
  const { t } = useI18n();
  const tb = t.admin.telegramBots;
  const { data, isLoading } = useTelegramBots();
  const [adding, setAdding] = useState(false);
  if (isLoading || !data) return <Spinner />;
  return (
    // The room below lets the last switches scroll clear of the chat button, which shows from `lg` up.
    <div className="space-y-6 lg:pb-20">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg font-semibold text-slate-900">{tb.title}</h3>
          <p className="truncate text-sm text-slate-500">{window.location.host}</p>
        </div>
        <Button className="shrink-0" onClick={() => setAdding(true)} disabled={adding}>
          <Plus size={16} /> {tb.add}
        </Button>
      </div>
      {adding && <AddBotForm onClose={() => setAdding(false)} />}
      {data.bots.length === 0 && !adding && (
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
          <EmptyState icon={<Bot size={40} />} title={tb.emptyTitle} description={tb.emptyBody} />
        </div>
      )}
      {data.bots.map((bot) => (
        <BotCard key={bot.id} bot={bot} data={data} />
      ))}
    </div>
  );
}

function AddBotForm({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const tb = t.admin.telegramBots;
  const refresh = useRefresh(TELEGRAM_KEYS);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!TELEGRAM_TOKEN_PATTERN.test(token.trim())) {
      setError(tb.tokenShape);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const added = await adminApi.addTelegramBot({ token: token.trim() });
      if (added.replaced) notify.success(tb.replaced(added.username ? `@${added.username}` : tb.unnamed));
      await refresh();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : tb.failed);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="rounded-xl border border-sky-200 bg-white p-4 shadow-sm sm:p-6">
      <Input
        label={tb.token}
        type="password"
        autoComplete="off"
        autoFocus
        value={token}
        error={error}
        hint={tb.tokenHint}
        onChange={(e) => {
          setToken(e.target.value);
          setError('');
        }}
        placeholder="123456789:ABCdefGhIJKlmNoPQRsTUVwxyz"
      />
      <div className="mt-4 flex flex-wrap gap-3">
        <Button type="submit" disabled={busy || !token.trim()}>
          {busy ? tb.connecting : tb.connect}
        </Button>
        <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
          {t.common.cancel}
        </Button>
      </div>
    </form>
  );
}

function BotCard({ bot, data }: { bot: TelegramBotDto; data: TelegramBotsDto }) {
  const { t } = useI18n();
  const tb = t.admin.telegramBots;
  const refresh = useRefresh(TELEGRAM_KEYS);
  const [busy, setBusy] = useState<TelegramFunction | 'test' | 'remove' | 'connect' | null>(null);
  const name = bot.username ? `@${bot.username}` : tb.unnamed;
  const receives = bot.functions.some((fn) => TELEGRAM_RECEIVING_FUNCTIONS.includes(fn));
  const deaf = receives && bot.webhook !== null && !bot.webhook.here;
  const buttonAway = bot.menuButton !== null && !bot.menuButton.here;

  const run = async (what: NonNullable<typeof busy>, work: () => Promise<void>) => {
    setBusy(what);
    try {
      await work();
    } catch (err) {
      notify.error(err instanceof ApiError ? err.message : tb.failed);
    } finally {
      setBusy(null);
    }
  };

  /** Ask for each yes the server wants, and try again with them. False when the owner said no. */
  const withConfirmations = async (
    send: (confirmed: TelegramConfirmation[]) => Promise<TelegramSwitchResultDto>,
    question: (warning: TelegramSwitchWarningDto) => Parameters<typeof ask>[0],
  ): Promise<boolean> => {
    let result = await send([]);
    while (result.warning) {
      if (!(await ask(question(result.warning)))) return false;
      result = await send(result.warning.needs);
    }
    return true;
  };

  const toggle = (fn: TelegramFunction, on: boolean) =>
    run(fn, async () => {
      const done = await withConfirmations(
        (confirmed) => adminApi.setTelegramFunction(bot.id, fn, { on, confirmed }),
        (warning) => ({
          message: tb.ask.title(tb.functions[fn].name, name),
          detail: warningLines(tb.ask, warning, fn, name).join('\n\n'),
          confirmLabel: warning.needs.includes('webhook') ? tb.ask.take : warning.needs.includes('move') ? tb.ask.move : tb.ask.yes,
        }),
      );
      if (!done) return;
      notify.success(on ? tb.switchedOn(tb.functions[fn].name, name) : tb.switchedOff(tb.functions[fn].name));
      await refresh();
    });

  const connect = () =>
    run('connect', async () => {
      const done = await withConfirmations(
        (confirmed) => adminApi.connectTelegramBot(bot.id, confirmed),
        (warning) => ({
          message: tb.ask.takeTitle(name),
          detail: warningLines(tb.ask, warning, null, name).join('\n\n'),
          confirmLabel: tb.ask.take,
        }),
      );
      if (!done) return;
      notify.success(tb.connected(name));
      await refresh();
    });

  const remove = () =>
    run('remove', async () => {
      const stops = bot.functions.map((fn) => tb.functions[fn].name).join(', ');
      const sure = await ask({
        message: tb.removeAsk(name),
        detail: [stops ? tb.removeStops(stops) : tb.removeIdle, tb.removeToken].join('\n\n'),
        action: 'remove',
      });
      if (!sure) return;
      await adminApi.removeTelegramBot(bot.id);
      await refresh();
    });

  const test = () =>
    run('test', async () => {
      const r = await adminApi.testTelegramBot(bot.id);
      if (!r.ok) {
        notify.error(tb.testFailed(r.description ?? ''));
        return;
      }
      for (const f of r.functions.filter((one) => !one.ok)) {
        const why = f.code === 'noGroup' ? tb.testNoGroup : f.code === 'noMenuButton' ? tb.testNoMenuButton : tb.testFailed(f.description ?? '');
        notify.error(`${tb.functions[f.function].name}: ${why}`);
      }
      const sent = r.functions.filter((f) => f.ok && isGroupFunction(f.function)).map((f) => tb.functions[f.function].name);
      if (sent.length > 0) notify.success(tb.testSent(sent.join(', ')));
      else if (r.functions.every((f) => f.ok)) notify.success(tb.testOk(name));
      // A test that finds its group has become a supergroup saves the group's new id.
      await refresh();
    });

  return (
    <section aria-label={name} className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-6">
        <div className="min-w-0">
          {bot.username ? (
            <a
              href={`https://t.me/${bot.username}`}
              target="_blank"
              rel="noreferrer"
              className="break-all text-base font-semibold text-sky-700 hover:underline"
            >
              {name}
            </a>
          ) : (
            <span className="text-base font-semibold text-slate-900">{name}</span>
          )}
          <StatusLines bot={bot} receives={receives} />
          {(deaf || buttonAway) && (
            <Button size="sm" variant="secondary" className="mt-2" onClick={connect} disabled={busy !== null}>
              {busy === 'connect' ? tb.connecting : tb.connectHere}
            </Button>
          )}
        </div>
        <div className="flex shrink-0 gap-2">
          <Button size="sm" variant="secondary" onClick={test} disabled={busy !== null}>
            {tb.test}
          </Button>
          <Button size="sm" variant="ghost" onClick={remove} disabled={busy !== null}>
            {tb.remove}
          </Button>
        </div>
      </div>
      {bot.functions.length === 0 && (
        <p className="border-t border-slate-100 bg-sky-50 px-4 py-3 text-sm text-sky-800 sm:px-6">{tb.newHint}</p>
      )}
      <ul className="divide-y divide-slate-100 border-t border-slate-100">
        {TELEGRAM_FUNCTIONS.map((fn) => {
          const Icon = ICONS[fn];
          const on = bot.functions.includes(fn);
          const other = on ? undefined : data.bots.find((b) => b.id !== bot.id && b.functions.includes(fn));
          return (
            <li key={fn} className="px-4 py-4 sm:px-6">
              <div className="flex items-start gap-3">
                <span
                  className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                    on ? 'bg-sky-50 text-sky-600' : 'bg-slate-100 text-slate-400'
                  }`}
                >
                  <Icon size={18} aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-900">{tb.functions[fn].name}</p>
                  <p className="mt-0.5 text-sm text-slate-500">{tb.functions[fn].body}</p>
                  {other && (
                    <p className="mt-1 text-xs text-amber-700">
                      {tb.onAnother(other.username ? `@${other.username}` : tb.unnamed)}
                    </p>
                  )}
                </div>
                <Switch
                  checked={on}
                  label={tb.functions[fn].name}
                  disabled={busy !== null}
                  onChange={(next) => void toggle(fn, next)}
                />
              </div>
              {on && isGroupFunction(fn) && <GroupField key={data.groups[fn] ?? ''} fn={fn} saved={data.groups[fn]} />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Where the bot's messages arrive and what its menu button opens. Test and production can share a bot, and a bot has one of each. */
function StatusLines({ bot, receives }: { bot: TelegramBotDto; receives: boolean }) {
  const { t } = useI18n();
  const tb = t.admin.telegramBots;
  if (bot.error) return <p className="mt-1 text-sm text-rose-600">{tb.noAnswer(bot.error)}</p>;
  const { webhook, menuButton } = bot;
  return (
    <div className="mt-1 space-y-1 text-sm">
      {webhook?.here ? (
        <p className="text-emerald-700">{tb.here}</p>
      ) : webhook?.url ? (
        <p className="break-words text-amber-700">{tb.elsewhere(siteOf(webhook.url))}</p>
      ) : receives ? (
        <p className="text-amber-700">{tb.notConnected}</p>
      ) : (
        <p className="text-slate-500">{bot.functions.length > 0 ? tb.sendsOnly : tb.notConnected}</p>
      )}
      {receives && webhook?.here && webhook.lastError && <p className="break-words text-rose-600">{tb.deliveryError(webhook.lastError)}</p>}
      {menuButton &&
        (menuButton.url === null ? (
          <p className="text-amber-700">{tb.menuNone}</p>
        ) : menuButton.here ? (
          <p className="break-words text-emerald-700">{tb.menuHere(menuButton.url)}</p>
        ) : (
          <p className="break-words text-amber-700">{tb.menuElsewhere(siteOf(menuButton.url))}</p>
        ))}
    </div>
  );
}

/** The group live chat or leads post to. It belongs to the function, so it stays when the function moves. */
function GroupField({ fn, saved }: { fn: TelegramGroupFunction; saved: string | null }) {
  const { t } = useI18n();
  const tb = t.admin.telegramBots;
  const refresh = useRefresh(TELEGRAM_KEYS);
  const [chatId, setChatId] = useState(saved ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await adminApi.setTelegramGroup(fn, { chatId: chatId.trim() || null });
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : tb.failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="mt-3 flex items-start gap-2 sm:ml-12 sm:max-w-md">
      <div className="min-w-0 flex-1">
        <Input
          aria-label={`${tb.functions[fn].name}: ${tb.groupId}`}
          inputMode="numeric"
          placeholder={`${tb.groupId}: -1001234567890`}
          value={chatId}
          error={error}
          hint={chatId.trim() ? undefined : tb.groupIdHint}
          onChange={(e) => {
            setChatId(e.target.value);
            setError('');
          }}
        />
      </div>
      <Button type="submit" size="sm" variant="secondary" className="py-2" disabled={busy || chatId.trim() === (saved ?? '')}>
        {busy ? t.common.saving : t.common.save}
      </Button>
    </form>
  );
}

/** What the owner is told before a switch takes something from somebody, a paragraph each. `fn` is null for a reconnect. */
function warningLines(
  texts: ReturnType<typeof useI18n>['t']['admin']['telegramBots']['ask'],
  warning: TelegramSwitchWarningDto,
  fn: TelegramFunction | null,
  to: string,
): string[] {
  const lines: string[] = [];
  const from = warning.movesFrom ? `@${warning.movesFrom}` : null;
  const moving = warning.needs.includes('move') && from !== null;
  if (moving) lines.push(texts.leaves(from));
  if (fn === 'support' && moving) lines.push(texts.support(to, from));
  if (fn === 'leads' && moving) lines.push(texts.leads(to));
  if (fn === 'miniapp' && moving) lines.push(texts.miniapp(from));
  if (fn === 'debtors') {
    if (warning.directors > 0) lines.push(texts.directors(to, warning.directors));
    if (warning.chats > 0) lines.push(texts.debtorChats(to, warning.chats));
  }
  if (fn === 'attendance') {
    if (warning.teachers + warning.directors > 0) lines.push(texts.people(to, warning.teachers, warning.directors));
    if (warning.chats > 0) lines.push(texts.parentChats(to, warning.chats));
  }
  if (warning.webhookSite) lines.push(texts.webhook(to, warning.webhookSite));
  if (warning.menuButtonSite) lines.push(texts.menuButton(to, warning.menuButtonSite));
  return lines;
}
