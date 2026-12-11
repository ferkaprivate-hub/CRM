import { randomBytes, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, IsNull, Not } from 'typeorm';
import { TELEGRAM_JOBS, type TelegramJob, type TelegramTestResultDto } from '@edu/contracts';
import { ENV } from '../../../config/config.module';
import type { Env } from '../../../config/env';
import { ChatMessage, ChatThread, TelegramSettings } from '../../../database/entities';

export interface TelegramConfig {
  /** The live-chat bot. */
  botToken: string | null;
  /** The leads bot's own token; null means the live-chat bot does it. */
  leadsBotToken: string | null;
  debtorsBotToken: string | null;
  /** The bot whose menu button opens this site as a Mini App. */
  miniappBotToken: string | null;
  groupChatId: string | null;
  leadsChatId: string | null;
  webhookSecret: string | null;
  supportBotUsername: string | null;
  leadsBotUsername: string | null;
  debtorsBotUsername: string | null;
  miniappBotUsername: string | null;
}

/** Telegram's answer, or why there is none. */
export interface TelegramResult<T = unknown> {
  ok: boolean;
  result?: T;
  description?: string;
  /**
   * Telegram itself answered. False when the request never got an answer — a
   * network fault worth trying again, unlike "bot is not a member", which
   * will say the same thing in five minutes.
   */
  answered: boolean;
}

/** A button under a message: a press sent back to the bot, or (private chats only) a Mini App to open. */
export type InlineButton = { text: string; callback_data: string } | { text: string; web_app: { url: string } };

export interface InlineKeyboard {
  inline_keyboard: InlineButton[][];
}

/** A bot's menu button, as `getChatMenuButton` describes it. */
export interface MenuButton {
  type: 'commands' | 'web_app' | 'default';
  text?: string;
  web_app?: { url: string };
}

/** The path every bot's updates arrive on; the bot's own id follows it. */
export const WEBHOOK_PATH = '/api/integrations/telegram/webhook';

const TIMEOUT_MS = 10_000;

/**
 * The Telegram bridge: credentials, and talking to the Bot API.
 *
 * Credentials live in `telegram_settings`, AES-256-GCM encrypted at rest, one
 * token per job (`TelegramJob`). In the old schema they sat in plaintext in a
 * table the anonymous key could read, which published the bot token to every
 * browser that loaded the app. No token is ever serialized to a client.
 */
@Injectable()
export class TelegramService {
  private readonly logger = new Logger(TelegramService.name);

  constructor(
    @InjectDataSource('admin') private readonly ds: DataSource,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /**
   * Settings row, falling back to the environment for the live-chat bot.
   *
   * `select: false` on the encrypted columns means they must be asked for
   * explicitly, so an ordinary find can never accidentally load a token.
   */
  async config(): Promise<TelegramConfig> {
    const row = await this.ds
      .getRepository(TelegramSettings)
      .createQueryBuilder('t')
      .addSelect(['t.botToken', 't.leadsBotToken', 't.debtorsBotToken', 't.miniappBotToken', 't.webhookSecret'])
      .orderBy('t.createdAt', 'ASC')
      .getOne();

    return {
      botToken: row?.botToken ?? this.env.TELEGRAM_BOT_TOKEN ?? null,
      leadsBotToken: row?.leadsBotToken ?? null,
      debtorsBotToken: row?.debtorsBotToken ?? null,
      miniappBotToken: row?.miniappBotToken ?? null,
      groupChatId: row?.groupChatId ?? this.env.TELEGRAM_GROUP_CHAT_ID ?? null,
      leadsChatId: row?.leadsChatId ?? this.env.TELEGRAM_LEADS_CHAT_ID ?? null,
      webhookSecret: row?.webhookSecret ?? this.env.TELEGRAM_WEBHOOK_SECRET ?? null,
      supportBotUsername: row?.supportBotUsername ?? null,
      leadsBotUsername: row?.leadsBotUsername ?? null,
      debtorsBotUsername: row?.debtorsBotUsername ?? null,
      miniappBotUsername: row?.miniappBotUsername ?? null,
    };
  }

  /** The token a job uses: its own, or for leads the live-chat bot's. */
  tokenFor(config: TelegramConfig, job: TelegramJob): string | null {
    if (job === 'support') return config.botToken;
    if (job === 'leads') return config.leadsBotToken ?? config.botToken;
    if (job === 'miniapp') return config.miniappBotToken;
    return config.debtorsBotToken;
  }

  /** A bot's numeric id: the part of its token before the colon, and public. */
  static botIdOf(token: string): string {
    return token.split(':')[0];
  }

  /** Which jobs the bot with this id does. One bot may do several. */
  jobsOf(botId: string | null, config: TelegramConfig): TelegramJob[] {
    if (!botId) return [];
    return TELEGRAM_JOBS.filter((job) => {
      const token = this.tokenFor(config, job);
      return token !== null && TelegramService.botIdOf(token) === botId;
    });
  }

  async isConfigured(): Promise<boolean> {
    const c = await this.config();
    return Boolean(c.botToken && c.groupChatId);
  }

  /** Upsert the single settings row. Tokens are encrypted by the transformer. */
  async saveConfig(patch: Partial<TelegramSettings>): Promise<void> {
    const repo = this.ds.getRepository(TelegramSettings);
    const existing = await repo.findOne({ where: {}, order: { createdAt: 'ASC' } });
    if (existing) {
      await repo.update(existing.id, patch);
    } else {
      await repo.save(repo.create(patch));
    }
  }

  /** The secret Telegram sends back with every update; made once and kept. */
  async webhookSecret(): Promise<string> {
    const current = (await this.config()).webhookSecret;
    if (current) return current;
    const secret = randomBytes(24).toString('hex');
    await this.saveConfig({ webhookSecret: secret });
    return secret;
  }

  /**
   * Constant-time comparison of the webhook secret.
   *
   * The old function verified nothing at all, despite the column existing —
   * anyone who found the URL could post fabricated staff replies into any
   * customer's conversation. `timingSafeEqual` needs equal lengths, hence the
   * explicit length check first.
   */
  verifySecret(provided: string | undefined, expected: string | null): boolean {
    if (!expected) return false;
    if (!provided) return false;
    const a = Buffer.from(provided);
    const b = Buffer.from(expected);
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }

  /**
   * One Bot API call. Never throws: every caller is either answering a person
   * who must not see Telegram's outage, or a job that will try again.
   */
  async call<T = unknown>(token: string, method: string, body: Record<string, unknown> = {}): Promise<TelegramResult<T>> {
    const base = this.env.TELEGRAM_API_URL ?? 'https://api.telegram.org';
    try {
      const res = await fetch(`${base}/bot${token}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const answer = (await res.json()) as { ok?: boolean; result?: T; description?: string };
      return { ok: Boolean(answer.ok), result: answer.result, description: answer.description, answered: true };
    } catch (error) {
      this.logger.warn(`Telegram ${method} failed: ${(error as Error).message}`);
      return { ok: false, description: (error as Error).message, answered: false };
    }
  }

  /** Who a token belongs to: Telegram's own check that it is a real bot. */
  getMe(token: string): Promise<TelegramResult<{ id: number; username?: string }>> {
    return this.call(token, 'getMe');
  }

  webhookInfo(token: string): Promise<TelegramResult<{ url?: string; last_error_message?: string }>> {
    return this.call(token, 'getWebhookInfo');
  }

  /** The bot's default menu button: what every private chat with it shows beside the message box. */
  menuButton(token: string): Promise<TelegramResult<MenuButton>> {
    return this.call(token, 'getChatMenuButton');
  }

  /**
   * Point a bot's updates at this server. The address carries the bot's id,
   * so one webhook handler can tell the bots apart and a bot doing several
   * jobs has one address for all of them.
   */
  async connect(token: string, baseUrl: string): Promise<TelegramResult> {
    return this.call(token, 'setWebhook', {
      url: `${baseUrl}${WEBHOOK_PATH}/${TelegramService.botIdOf(token)}`,
      secret_token: await this.webhookSecret(),
      allowed_updates: ['message', 'edited_message', 'callback_query'],
    });
  }

  /** Plain text unless `html`; HTML, never Markdown, for the reasons below. */
  async send(
    token: string,
    chatId: string | number,
    text: string,
    opts: { html?: boolean; replyToMessageId?: number | null; keyboard?: InlineKeyboard } = {},
  ): Promise<TelegramResult<{ message_id?: number }>> {
    return this.call<{ message_id?: number }>(token, 'sendMessage', {
      chat_id: chatId,
      text,
      // HTML, never Markdown: the caller escapes the user's text, and an
      // unmatched `_` or `*` in a message makes Telegram refuse a Markdown
      // message outright, losing it.
      ...(opts.html ? { parse_mode: 'HTML' } : {}),
      ...(opts.replyToMessageId ? { reply_to_message_id: opts.replyToMessageId } : {}),
      ...(opts.keyboard ? { reply_markup: opts.keyboard } : {}),
    });
  }

  /**
   * A picture with a plain-text caption, uploaded as `multipart/form-data`
   * (the parents' attendance table). Never throws, like `call`.
   */
  async sendPhoto(
    token: string,
    chatId: string | number,
    png: Buffer,
    opts: { caption?: string; filename?: string } = {},
  ): Promise<TelegramResult<{ message_id?: number }>> {
    const base = this.env.TELEGRAM_API_URL ?? 'https://api.telegram.org';
    const form = new FormData();
    form.append('chat_id', String(chatId));
    if (opts.caption) form.append('caption', opts.caption.slice(0, 1024));
    form.append('photo', new Blob([new Uint8Array(png)], { type: 'image/png' }), opts.filename ?? 'attendance.png');
    try {
      const res = await fetch(`${base}/bot${token}/sendPhoto`, {
        method: 'POST',
        body: form,
        // An upload takes longer than a message.
        signal: AbortSignal.timeout(TIMEOUT_MS * 3),
      });
      const answer = (await res.json()) as { ok?: boolean; result?: { message_id?: number }; description?: string };
      return { ok: Boolean(answer.ok), result: answer.result, description: answer.description, answered: true };
    } catch (error) {
      this.logger.warn(`Telegram sendPhoto failed: ${(error as Error).message}`);
      return { ok: false, description: (error as Error).message, answered: false };
    }
  }

  /**
   * Post a visitor message into the support group.
   *
   * Never throws: an outage at Telegram must not fail the user's send. The
   * message is already saved by the time this runs.
   */
  async sendToGroup(text: string, replyToMessageId?: number | null): Promise<{ messageId: number | null }> {
    const config = await this.config();
    if (!config.botToken || !config.groupChatId) return { messageId: null };
    const r = await this.send(config.botToken, config.groupChatId, text, { html: true, replyToMessageId });
    return { messageId: r.ok ? (r.result?.message_id ?? null) : null };
  }

  /**
   * Post a new sales lead into the leads group, with the leads bot.
   *
   * Plain text, not Markdown: a lead's words are typed by a stranger on a
   * public form, and one stray `_` or `*` makes Telegram reject a Markdown
   * message outright — losing the very lead it was meant to announce.
   */
  async sendToLeadsGroup(text: string): Promise<{ messageId: number | null }> {
    const config = await this.config();
    const token = this.tokenFor(config, 'leads');
    if (!token || !config.leadsChatId) return { messageId: null };
    const r = await this.send(token, config.leadsChatId, text);
    return { messageId: r.ok ? (r.result?.message_id ?? null) : null };
  }

  /**
   * Check a job's bot and report Telegram's own answer. Support and leads post
   * a short line to their group, because "saved" proves nothing about whether
   * the bot is in it; the debtors bot has no group of its own, so Telegram is
   * asked who the bot is.
   */
  async testSend(job: TelegramJob): Promise<TelegramTestResultDto> {
    const config = await this.config();
    const token = this.tokenFor(config, job);
    if (!token) return { ok: false, description: 'No bot token is set.' };
    if (job === 'debtors') {
      const me = await this.getMe(token);
      return { ok: me.ok, description: me.ok ? `@${me.result?.username ?? ''}` : me.description };
    }
    if (job === 'miniapp') {
      // The bot exists, and its menu button really opens a page.
      const me = await this.getMe(token);
      if (!me.ok) return { ok: false, description: me.description };
      const button = await this.menuButton(token);
      const url = button.ok && button.result?.type === 'web_app' ? (button.result.web_app?.url ?? null) : null;
      if (!url) return button.ok ? { ok: false, code: 'noMenuButton' } : { ok: false, description: button.description };
      return { ok: true, description: `@${me.result?.username ?? ''} → ${url}` };
    }
    const chatId = job === 'support' ? config.groupChatId : config.leadsChatId;
    if (!chatId) return { ok: false, description: 'No chat ID is set for this group.' };
    const text =
      job === 'support'
        ? 'Eduway test: live chat messages will arrive in this group.'
        : 'Eduway test: new CRM leads will arrive in this group.';
    const r = await this.send(token, chatId, text);
    return { ok: r.ok, description: r.description };
  }

  /**
   * Which thread an inbound group message belongs to.
   *
   * Two ways in, and nothing else:
   *   1. `/reply <threadId> <text>` — explicit, wins over everything
   *   2. a native Telegram reply to a message we sent — matched by message id
   *
   * A plain message that replies to nothing is **not** delivered. The group is
   * a working room, so people talk in it; the original function guessed that a
   * loose message answered the most recently active conversation, which sent
   * ordinary group chatter to whichever school had written last. Answering a
   * school means replying to that school's message.
   */
  async resolveInbound(message: {
    text: string;
    replyToMessageId?: number | null;
  }): Promise<{ threadId: string; text: string } | null> {
    const text = message.text;

    if (text.startsWith('/reply ')) {
      const parts = text.slice(7).trim().split(/\s+/);
      const threadId = parts[0];
      const replyText = parts.slice(1).join(' ');
      if (!threadId || !replyText) return null;
      const exists = await this.ds
        .getRepository(ChatThread)
        .findOne({ where: { id: threadId } })
        .catch(() => null);
      return exists ? { threadId, text: replyText } : null;
    }

    if (message.replyToMessageId) {
      const original = await this.ds.getRepository(ChatMessage).findOne({
        where: { telegramMessageId: String(message.replyToMessageId) },
      });
      if (original) return { threadId: original.threadId, text };
    }

    return null;
  }

  /** Reply-threading target: prefer the last staff message, else the last of any. */
  async lastTelegramMessageId(threadId: string): Promise<number | null> {
    const repo = this.ds.getRepository(ChatMessage);
    const lastStaff = await repo.findOne({
      where: { threadId, sender: 'staff', telegramMessageId: Not(IsNull()) },
      order: { createdAt: 'DESC' },
    });
    if (lastStaff?.telegramMessageId) return Number(lastStaff.telegramMessageId);

    const lastAny = await repo.findOne({
      where: { threadId, telegramMessageId: Not(IsNull()) },
      order: { createdAt: 'DESC' },
    });
    return lastAny?.telegramMessageId ? Number(lastAny.telegramMessageId) : null;
  }
}
