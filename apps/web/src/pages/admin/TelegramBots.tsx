import { useState } from 'react';
import { Bot } from 'lucide-react';
import type { TelegramBotSlotDto, TelegramMenuButtonDto, TelegramWebhookDto } from '@edu/contracts';
import { adminApi } from '@/api/resources';
import { ApiError } from '@/api/http';
import { Button, Input, Spinner } from '@/components/ui';
import { useRefresh, useTelegramBots } from '@/queries/hooks';
import { TELEGRAM_KEYS } from '@/queries/keys';
import { useI18n } from '@/i18n';
import { notify } from '@/lib/feedback';

/**
 * The platform's Telegram bots, one slot per job: live chat, leads, the
 * morning debtor lists and the Mini App, whose menu button opens this site
 * inside Telegram (the owner's decisions). Owner only — the server
 * refuses everyone else. A token is write-only: it is sent, checked by
 * Telegram and kept encrypted, and only the bot's @name ever comes back.
 */
export function TelegramBotsTab() {
  const { t } = useI18n();
  const { data, isLoading } = useTelegramBots();
  if (isLoading || !data) return <Spinner />;
  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2">
          <Bot size={22} className="text-sky-600" />
          <h3 className="text-lg font-semibold text-slate-900">{t.admin.telegramBots.title}</h3>
        </div>
        <p className="mt-2 max-w-3xl text-sm text-slate-500">{t.admin.telegramBots.intro}</p>
      </div>
      {data.slots.map((slot) => (
        <SlotCard key={slot.job} slot={slot} time={data.debtorsTime} />
      ))}
    </div>
  );
}

function SlotCard({ slot, time }: { slot: TelegramBotSlotDto; time: string }) {
  const { t } = useI18n();
  const tb = t.admin.telegramBots;
  const refresh = useRefresh(TELEGRAM_KEYS);
  const [token, setToken] = useState('');
  const [chatId, setChatId] = useState(slot.chatId ?? '');
  const [busy, setBusy] = useState<'save' | 'test' | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  // Only live chat and leads post to a group of their own.
  const hasChat = slot.job === 'support' || slot.job === 'leads';
  const body = slot.job === 'debtors' ? tb.jobs.debtors.body(time) : tb.jobs[slot.job].body;

  const save = async () => {
    setBusy('save');
    setNote(null);
    try {
      const r = await adminApi.saveTelegramBot(slot.job, {
        // Empty keeps the token there is: it cannot be shown, so it cannot be
        // put back, and saving a group ID must not wipe it.
        ...(token.trim() ? { token: token.trim() } : {}),
        ...(hasChat ? { chatId: chatId.trim() || null } : {}),
      });
      setToken('');
      // Success is a popup; Telegram refusing to connect stays by the form.
      if (r.connected && !r.connected.ok) setNote({ ok: false, text: tb.notConnected(r.connected.description ?? '') });
      else notify.success(r.connected ? tb.connected : tb.saved);
      await refresh();
    } catch (err) {
      setNote({ ok: false, text: err instanceof ApiError ? err.message : tb.failed });
    } finally {
      setBusy(null);
    }
  };

  // Tests what is saved, not what is typed.
  const test = async () => {
    setBusy('test');
    setNote(null);
    try {
      const r = await adminApi.testTelegramBot(slot.job);
      if (r.ok) notify.success(slot.job === 'debtors' || slot.job === 'miniapp' ? tb.testOk(r.description ?? '') : tb.testSent);
      else notify.error(r.code === 'noMenuButton' ? tb.noMenuButton : tb.testFailed(r.description ?? ''));
    } catch (err) {
      notify.error(err instanceof ApiError ? err.message : tb.testFailed(''));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-label={tb.jobs[slot.job].name} className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h4 className="text-base font-semibold text-slate-900">{tb.jobs[slot.job].name}</h4>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">{body}</p>
        </div>
        {slot.username ? (
          <a
            href={`https://t.me/${slot.username}`}
            target="_blank"
            rel="noreferrer"
            className="rounded-full bg-sky-50 px-3 py-1 text-sm font-medium text-sky-700 hover:underline"
          >
            @{slot.username}
          </a>
        ) : (
          <span className="rounded-full bg-slate-100 px-3 py-1 text-sm text-slate-500">{tb.notSet}</span>
        )}
      </div>

      {slot.borrowedFrom && <p className="mt-3 text-xs text-slate-500">{tb.borrowed}</p>}
      {slot.webhook && <WebhookLine webhook={slot.webhook} />}
      {slot.menuButton && <MenuButtonLine button={slot.menuButton} />}

      <div className={`mt-4 grid grid-cols-1 gap-4 ${hasChat ? 'sm:grid-cols-2' : ''}`}>
        <Input
          label={tb.token}
          type="password"
          autoComplete="off"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder={slot.configured && !slot.borrowedFrom ? tb.tokenKeep : '123456789:ABCdefGhIJKlmNoPQRsTUVwxyz'}
        />
        {hasChat && (
          <Input
            label={tb.chatId}
            inputMode="numeric"
            value={chatId}
            onChange={(e) => setChatId(e.target.value)}
            placeholder="-1001234567890"
          />
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button onClick={save} disabled={busy !== null}>
          {busy === 'save' ? t.common.saving : tb.save}
        </Button>
        <Button variant="secondary" onClick={test} disabled={busy !== null || !slot.configured}>
          {busy === 'test' ? t.common.saving : tb.test}
        </Button>
        {note && (
          <span role="status" className={`text-sm ${note.ok ? 'text-emerald-600' : 'text-rose-600'}`}>
            {note.text}
          </span>
        )}
      </div>
    </section>
  );
}

/** Where the bot's messages arrive. Test and production can share a bot, and a bot has one address. */
function WebhookLine({ webhook }: { webhook: TelegramWebhookDto }) {
  const { t } = useI18n();
  const tb = t.admin.telegramBots;
  const host = (() => {
    try {
      return webhook.url ? new URL(webhook.url).host : '';
    } catch {
      return webhook.url ?? '';
    }
  })();
  return (
    <div className="mt-3 space-y-1 text-xs">
      {webhook.here ? (
        <p className="text-emerald-700">{tb.webhookHere}</p>
      ) : webhook.url ? (
        <p className="text-amber-700">{tb.webhookElsewhere(host)}</p>
      ) : (
        <p className="text-amber-700">{tb.webhookNone}</p>
      )}
      {webhook.lastError && <p className="text-rose-600">{tb.webhookError(webhook.lastError)}</p>}
    </div>
  );
}

/** Which site the Mini App bot's menu button opens. A bot has one button, so the slot shows where it points. */
function MenuButtonLine({ button }: { button: TelegramMenuButtonDto }) {
  const { t } = useI18n();
  const tb = t.admin.telegramBots;
  return (
    <div className="mt-1 text-xs">
      {button.url === null ? (
        <p className="text-amber-700">{tb.menuNone}</p>
      ) : button.here ? (
        <p className="break-all text-emerald-700">{tb.menuHere(button.url)}</p>
      ) : (
        <p className="break-all text-amber-700">{tb.menuElsewhere(button.url)}</p>
      )}
    </div>
  );
}
