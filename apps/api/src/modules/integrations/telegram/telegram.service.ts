import { randomBytes, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager, IsNull, Not } from 'typeorm';
import {
  TELEGRAM_FUNCTIONS,
  TELEGRAM_RECEIVING_FUNCTIONS,
  type TelegramFunction,
  type TelegramGroupFunction,
  type TelegramTestResultDto,
} from '@edu/contracts';
import { translate } from '../../../common/i18n';
import { ENV } from '../../../config/config.module';
import type { Env } from '../../../config/env';
import { ChatMessage, ChatThread, TelegramBot, TelegramFunctionBot, TelegramSettings } from '../../../database/entities';

/** A bot as the server uses it, token and all: never sent to a client. */
export interface BotRecord {
  /** Its row, or `env` while it still comes from `TELEGRAM_BOT_TOKEN`. */
  id: string;
  /** The bot's own numeric id, in Telegram and in its webhook's address. */
  telegramId: string;
  token: string;
  username: string | null;
}

export interface TelegramConfig {
  bots: BotRecord[];
  /** The bot each function is on. A function that is off is not here. */
  on: Partial<Record<TelegramFunction, BotRecord>>;
  /** Functions still on the environment's bot because nobody has switched them yet. */
  fromEnv: TelegramFunction[];
  groupChatId: string | null;
  leadsChatId: string | null;
  webhookSecret: string | null;
}

/** The id the page gives a bot that only the server's environment knows. */
export const ENV_BOT = 'env';

/** What `TELEGRAM_BOT_TOKEN` does until the owner switches these functions: the live chat, and the leads with it. */
const ENV_FUNCTIONS: TelegramFunction[] = ['support', 'leads'];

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
  /** Refused because the group is a supergroup now: its new id. */
  migratedTo?: string;
}

/** Where a post goes: a bot, and the chat it writes to. */
export interface PostTarget {
  token: string;
  chatId: string;
}

/** A button under a message: a press sent back to the bot, a link, or (private chats only) a Mini App to open. */
export type InlineButton =
  | { text: string; callback_data: string }
  | { text: string; url: string }
  | { text: string; web_app: { url: string } };

export interface InlineKeyboard {
  inline_keyboard: InlineButton[][];
}

/** A bot's menu button, as `getChatMenuButton` describes it. */
export interface MenuButton {
  type: 'commands' | 'web_app' | 'default';
  text?: string;
  web_app?: { url: string };
}

/** The per-job slots of before 2026-12-12 (`TelegramSettings`), cleared when their bot is removed. */
const LEGACY_SLOTS = [
  ['legacySupportToken', 'legacySupportUsername'],
  ['legacyLeadsToken', 'legacyLeadsUsername'],
  ['legacyDebtorsToken', 'legacyDebtorsUsername'],
  ['legacyMiniappToken', 'legacyMiniappUsername'],
] as const;

/** The path every bot's updates arrive on; the bot's own id follows it. */
export const WEBHOOK_PATH = '/api/integrations/telegram/webhook';

const TIMEOUT_MS = 10_000;

/**
 * The Telegram bridge: credentials, and talking to the Bot API.
 *
 * Each bot is a row of `telegram_bots` with its token, AES-256-GCM encrypted at
 * rest, and `telegram_functions` says which bot does what. In the old schema
 * the token sat in plaintext in a table the anonymous key could read, which
 * published it to every browser that loaded the app. No token is ever
 * serialized to a client.
 */
@Injectable()
export class TelegramService {
  private readonly logger = new Logger(TelegramService.name);

  constructor(
    @InjectDataSource('admin') private readonly ds: DataSource,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /**
   * The bots, what each does, and the groups — falling back to the environment
   * for what the owner has not set.
   *
   * `select: false` on the encrypted columns means they must be asked for
   * explicitly, so an ordinary find can never accidentally load a token.
   */
  async config(): Promise<TelegramConfig> {
    const [row, saved, functions] = await Promise.all([
      this.ds
        .getRepository(TelegramSettings)
        .createQueryBuilder('t')
        .addSelect('t.webhookSecret')
        .orderBy('t.createdAt', 'ASC')
        .getOne(),
      this.ds.getRepository(TelegramBot).createQueryBuilder('b').addSelect('b.token').orderBy('b.createdAt', 'ASC').getMany(),
      this.ds.getRepository(TelegramFunctionBot).find(),
    ]);

    const bots: BotRecord[] = saved.map((b) => ({ id: b.id, telegramId: b.telegramId, token: b.token, username: b.username }));
    const on: TelegramConfig['on'] = {};
    for (const { fn, botId } of functions) {
      const bot = bots.find((b) => b.id === botId);
      if (bot) on[fn] = bot;
    }

    const envToken = this.env.TELEGRAM_BOT_TOKEN;
    const fromEnv = envToken ? ENV_FUNCTIONS.filter((fn) => !functions.some((f) => f.fn === fn)) : [];
    if (envToken && fromEnv.length) {
      const telegramId = TelegramService.botIdOf(envToken);
      let bot = bots.find((b) => b.telegramId === telegramId);
      if (!bot) {
        bot = { id: ENV_BOT, telegramId, token: envToken, username: null };
        bots.push(bot);
      }
      for (const fn of fromEnv) on[fn] = bot;
    }

    return {
      bots,
      on,
      fromEnv,
      groupChatId: row?.groupChatId ?? this.env.TELEGRAM_GROUP_CHAT_ID ?? null,
      leadsChatId: row?.leadsChatId ?? this.env.TELEGRAM_LEADS_CHAT_ID ?? null,
      webhookSecret: row?.webhookSecret ?? this.env.TELEGRAM_WEBHOOK_SECRET ?? null,
    };
  }

  /** A bot's numeric id: the part of its token before the colon, and public. */
  static botIdOf(token: string): string {
    return token.split(':')[0];
  }

  /** Whether a function answers people, so its bot's messages must arrive here. */
  static receives(fn: TelegramFunction): boolean {
    return TELEGRAM_RECEIVING_FUNCTIONS.includes(fn);
  }

  /** What a bot does here, by its row. */
  functionsOf(config: TelegramConfig, bot: BotRecord): TelegramFunction[] {
    return TELEGRAM_FUNCTIONS.filter((fn) => config.on[fn]?.id === bot.id);
  }

  /** What the bot with this Telegram id does here: how a webhook, which knows only that id, tells. */
  functionsOfTelegramId(config: TelegramConfig, telegramId: string | null): TelegramFunction[] {
    if (!telegramId) return [];
    return TELEGRAM_FUNCTIONS.filter((fn) => config.on[fn]?.telegramId === telegramId);
  }

  /** The group a function posts to. */
  groupOf(config: TelegramConfig, fn: TelegramGroupFunction): string | null {
    return fn === 'support' ? config.groupChatId : config.leadsChatId;
  }

  /**
   * Remember that a Telegram account has started this bot, having just heard
   * from it here: from now on the bot may write to it. So a person whose
   * function moved to another bot only has to open that bot and press Start.
   * Every link of that account is marked: one person may be a director at one
   * centre and a teacher at another. Says nothing to an account that is linked
   * nowhere.
   */
  async started(chatId: string, telegramId: string): Promise<void> {
    for (const table of ['debtors_bot_links', 'teacher_bot_links']) {
      await this.ds.query(
        `UPDATE "${table}" SET "bot_ids" = array_append("bot_ids", $2), "updated_at" = now()
          WHERE "chat_id" = $1 AND NOT ($2 = ANY("bot_ids"))`,
        [chatId, telegramId],
      );
    }
  }

  // ── What the owner's page saves ───────────────────────────────────────

  /** Upsert the single settings row. The secret is encrypted by the transformer. */
  async saveSettings(patch: Partial<TelegramSettings>, m: EntityManager = this.ds.manager): Promise<void> {
    const repo = m.getRepository(TelegramSettings);
    const existing = await repo.findOne({ where: {}, order: { createdAt: 'ASC' } });
    if (existing) {
      await repo.update(existing.id, patch);
    } else {
      await repo.save(repo.create(patch));
    }
  }

  /**
   * A group live chat or leads post to has become a supergroup, which gives it
   * a new id: go on with that one. Both follow at once when they share the
   * group, whichever of them heard of it. Saved only while the old id is still
   * the one in use, so a repeat changes nothing and a group the owner has just
   * chosen stays. The support group is told, by the call that changed it: a
   * message from before can no longer be answered there.
   */
  async followGroup(from: string, to: string): Promise<void> {
    const moved = await this.ds.transaction(async (m) => {
      // The table, not the row: while the group is the environment's there may be no row.
      await m.query('LOCK TABLE "telegram_settings" IN SHARE ROW EXCLUSIVE MODE');
      const row = await m.getRepository(TelegramSettings).findOne({ where: {}, order: { createdAt: 'ASC' } });
      const patch: Partial<TelegramSettings> = {};
      if ((row?.groupChatId ?? this.env.TELEGRAM_GROUP_CHAT_ID) === from) patch.groupChatId = to;
      if ((row?.leadsChatId ?? this.env.TELEGRAM_LEADS_CHAT_ID) === from) patch.leadsChatId = to;
      if (Object.keys(patch).length) await this.saveSettings(patch, m);
      return { support: Boolean(patch.groupChatId), leads: Boolean(patch.leadsChatId) };
    });
    if (!moved.support && !moved.leads) return;
    const whose = moved.support && moved.leads ? 'Support and leads' : moved.support ? 'Support' : 'Leads';
    this.logger.log(`${whose} group ${from} became a supergroup: its id is now ${to}`);
    if (!moved.support) return;
    const bot = (await this.config()).on.support;
    const note = (['uz', 'ru', 'en'] as const).map((language) => translate(language, 'supportGroup.moved')).join('\n\n');
    if (bot) await this.send(bot.token, to, note);
  }

  /** Keep a new bot; its token is encrypted by the transformer. */
  async addBot(token: string, username: string | null): Promise<string> {
    const repo = this.ds.getRepository(TelegramBot);
    const bot = await repo.save(repo.create({ telegramId: TelegramService.botIdOf(token), token, username }));
    return bot.id;
  }

  async updateBot(id: string, patch: { token?: string; username?: string | null }): Promise<void> {
    await this.ds.getRepository(TelegramBot).update(id, patch);
  }

  /** Put a function on a bot, or switch it off with null. */
  async assign(fn: TelegramFunction, botId: string | null): Promise<void> {
    await this.ds.getRepository(TelegramFunctionBot).save({ fn, botId });
  }

  /**
   * Forget a bot and its token, the copy in the old per-job slots included.
   * Whatever it did is switched off: the foreign key empties those rows.
   */
  async deleteBot(bot: BotRecord): Promise<void> {
    await this.ds.transaction(async (m) => {
      const settings = m.getRepository(TelegramSettings);
      const rows = await settings
        .createQueryBuilder('t')
        .select('t.id')
        .addSelect(LEGACY_SLOTS.map(([token]) => `t.${token}`))
        .getMany();
      for (const row of rows) {
        const patch: Partial<TelegramSettings> = {};
        for (const [token, username] of LEGACY_SLOTS) {
          const value = row[token];
          if (value && TelegramService.botIdOf(value) === bot.telegramId) Object.assign(patch, { [token]: null, [username]: null });
        }
        if (Object.keys(patch).length) await settings.update(row.id, patch);
      }
      await m.getRepository(TelegramBot).delete(bot.id);
    });
  }

  /**
   * Who a move to another bot leaves behind: centre teachers and directors
   * whose Telegram never started that bot, and the group chats the function
   * posts to, which the bot has to be added to. Every centre's, so on the
   * admin connection.
   */
  async leftBehind(fn: TelegramFunction, telegramId: string): Promise<{ teachers: number; directors: number; chats: number }> {
    const none = { teachers: 0, directors: 0, chats: 0 };
    if (fn !== 'debtors' && fn !== 'attendance') return none;
    const links = (table: 'teacher_bot_links' | 'debtors_bot_links') => `(
      SELECT count(*)::int FROM "${table}" l
        JOIN "organizations" o ON o."id" = l."organization_id" AND o."type" = 'course_center' AND o."status" = 'active'
        JOIN "users" u ON u."id" = l."user_id" AND u."status" = 'active'
       WHERE l."chat_id" IS NOT NULL AND NOT ($1 = ANY(l."bot_ids")))`;
    const column = fn === 'debtors' ? 'telegram_chat_id' : 'parents_chat_id';
    const [row]: { teachers: number; directors: number; chats: number }[] = await this.ds.query(
      `SELECT ${links('teacher_bot_links')} AS teachers, ${links('debtors_bot_links')} AS directors,
         (SELECT count(*)::int FROM "courses" c
            JOIN "organizations" o ON o."id" = c."organization_id" AND o."type" = 'course_center' AND o."status" = 'active'
           WHERE c."${column}" IS NOT NULL AND (c."end_date" IS NULL OR c."end_date" >= CURRENT_DATE)) AS chats`,
      [telegramId],
    );
    // A teacher's link is for attendance alone.
    return fn === 'debtors' ? { ...row, teachers: 0 } : row;
  }

  /** The secret Telegram sends back with every update; made once and kept. */
  async webhookSecret(): Promise<string> {
    const current = (await this.config()).webhookSecret;
    if (current) return current;
    const secret = randomBytes(24).toString('hex');
    await this.saveSettings({ webhookSecret: secret });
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

  /** One Bot API call, its body as JSON. */
  call<T = unknown>(token: string, method: string, body: Record<string, unknown> = {}): Promise<TelegramResult<T>> {
    return this.request(token, method, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  }

  /**
   * The one place a request goes out and Telegram's answer is read. Never
   * throws: every caller is either answering a person who must not see
   * Telegram's outage, or a job that will try again.
   */
  private async request<T>(
    token: string,
    method: string,
    init: Pick<RequestInit, 'headers' | 'body'>,
    timeoutMs = TIMEOUT_MS,
  ): Promise<TelegramResult<T>> {
    const base = this.env.TELEGRAM_API_URL ?? 'https://api.telegram.org';
    try {
      const res = await fetch(`${base}/bot${token}/${method}`, { method: 'POST', ...init, signal: AbortSignal.timeout(timeoutMs) });
      const answer = (await res.json()) as {
        ok?: boolean;
        result?: T;
        description?: string;
        parameters?: { migrate_to_chat_id?: number };
      };
      const newId = answer.parameters?.migrate_to_chat_id;
      return {
        ok: Boolean(answer.ok),
        result: answer.result,
        description: answer.description,
        answered: true,
        ...(newId ? { migratedTo: String(newId) } : {}),
      };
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
   * things has one address for all of them.
   */
  async connect(token: string, baseUrl: string): Promise<TelegramResult> {
    return this.call(token, 'setWebhook', {
      url: `${baseUrl}${WEBHOOK_PATH}/${TelegramService.botIdOf(token)}`,
      secret_token: await this.webhookSecret(),
      allowed_updates: ['message', 'edited_message', 'callback_query'],
    });
  }

  /** Stop Telegram delivering a bot's updates. What is already waiting is kept for whoever connects it next. */
  disconnect(token: string): Promise<TelegramResult> {
    return this.call(token, 'deleteWebhook');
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
      // Somebody may have deleted the message this threads under; the new one still has to arrive.
      ...(opts.replyToMessageId ? { reply_to_message_id: opts.replyToMessageId, allow_sending_without_reply: true } : {}),
      ...(opts.keyboard ? { reply_markup: opts.keyboard } : {}),
    });
  }

  /**
   * A picture with a plain-text caption, uploaded as `multipart/form-data`
   * (the parents' attendance table). Never throws, like `call`.
   */
  sendPhoto(
    token: string,
    chatId: string | number,
    png: Buffer,
    opts: { caption?: string; filename?: string } = {},
  ): Promise<TelegramResult<{ message_id?: number }>> {
    const form = new FormData();
    form.append('chat_id', String(chatId));
    if (opts.caption) form.append('caption', opts.caption.slice(0, 1024));
    form.append('photo', new Blob([new Uint8Array(png)], { type: 'image/png' }), opts.filename ?? 'attendance.png');
    // An upload takes longer than a message.
    return this.request(token, 'sendPhoto', { body: form }, TIMEOUT_MS * 3);
  }

  /**
   * One post to a group, sent once more if the group has become a supergroup:
   * Telegram then refuses the old id and names the new one. The webhook says so
   * too, but only to the site the bot's messages arrive on, and test and
   * production may share a bot.
   *
   * `follow` saves the new id and says where the group's posts go now: another
   * chat altogether if somebody has just chosen one. Null, or the same chat
   * still, and it is not sent again. `to` is where it went in the end, for
   * whatever is posted after it.
   *
   * A new id that could not be saved counts as no answer, so that a post which
   * is tried again later is not given up as refused.
   */
  async post<T>(
    to: PostTarget,
    send: (to: PostTarget) => Promise<TelegramResult<T>>,
    follow: (newId: string) => Promise<PostTarget | null>,
  ): Promise<{ answer: TelegramResult<T>; to: PostTarget }> {
    const answer = await send(to);
    if (!answer.migratedTo) return { answer, to };
    let now: PostTarget | null;
    try {
      now = await follow(answer.migratedTo);
    } catch (error) {
      this.logger.warn(`Group ${to.chatId} is ${answer.migratedTo} now, which could not be saved: ${(error as Error).message}`);
      return { answer: { ...answer, answered: false }, to };
    }
    if (!now || now.chatId === to.chatId) return { answer, to };
    return { answer: await send(now), to: now };
  }

  /** Where live chat or leads post now, or null while they are off or have no group. */
  private async groupTarget(fn: TelegramGroupFunction): Promise<PostTarget | null> {
    const config = await this.config();
    const bot = config.on[fn];
    const chatId = this.groupOf(config, fn);
    return bot && chatId ? { token: bot.token, chatId } : null;
  }

  /** A post to the live chat's or the leads' group, following it. Null when there is nowhere to post. */
  private async postToGroup<T>(fn: TelegramGroupFunction, send: (to: PostTarget) => Promise<TelegramResult<T>>) {
    const to = await this.groupTarget(fn);
    if (!to) return null;
    return this.post(to, send, async (newId) => {
      await this.followGroup(to.chatId, newId);
      return this.groupTarget(fn);
    });
  }

  /**
   * Post a visitor message into the support group.
   *
   * Never throws: an outage at Telegram must not fail the user's send. The
   * message is already saved by the time this runs.
   */
  async sendToGroup(threadId: string, text: string): Promise<{ messageId: number; source: string } | null> {
    const numbering = (to: PostTarget) => TelegramService.sourceOf(TelegramService.botIdOf(to.token), to.chatId);
    const posted = await this.postToGroup('support', async (to) => {
      const replyToMessageId = await this.lastTelegramMessageId(threadId, numbering(to));
      return this.send(to.token, to.chatId, text, { html: true, replyToMessageId });
    });
    const messageId = posted?.answer.ok ? posted.answer.result?.message_id : undefined;
    return posted && messageId ? { messageId, source: numbering(posted.to) } : null;
  }

  /**
   * Which numbering a Telegram message id is in: see `ChatMessage.telegramSource`.
   * A supergroup's id is -100 followed by ten digits or more.
   */
  static sourceOf(telegramId: string, chatId: string | number): string {
    return Number(chatId) <= -1_000_000_000_000 ? String(chatId) : `${telegramId}:${chatId}`;
  }

  /**
   * Post a new sales lead into the leads group, with the leads bot.
   *
   * Plain text, not Markdown: a lead's words are typed by a stranger on a
   * public form, and one stray `_` or `*` makes Telegram reject a Markdown
   * message outright — losing the very lead it was meant to announce.
   */
  async sendToLeadsGroup(text: string): Promise<{ messageId: number | null }> {
    const posted = await this.postToGroup('leads', (to) => this.send(to.token, to.chatId, text));
    return { messageId: posted?.answer.ok ? (posted.answer.result?.message_id ?? null) : null };
  }

  /**
   * Check a bot and report Telegram's own answers: that the token is a bot's,
   * then what can be tried of its functions. Live chat and leads post a short
   * line to their group, the way a real post goes there, because "on" proves
   * nothing about whether the bot is in it, and the Mini App's menu button must
   * really open a page. Debtors and attendance have no group of their own, so
   * there is nothing more to try.
   */
  async test(config: TelegramConfig, bot: BotRecord): Promise<TelegramTestResultDto> {
    const me = await this.getMe(bot.token);
    if (!me.ok) return { ok: false, username: bot.username, description: me.description, functions: [] };
    const functions: TelegramTestResultDto['functions'] = [];
    for (const fn of this.functionsOf(config, bot)) {
      if (fn === 'support' || fn === 'leads') {
        const text =
          fn === 'support'
            ? 'Eduway test: live chat messages will arrive in this group.'
            : 'Eduway test: new CRM leads will arrive in this group.';
        const r = (await this.postToGroup(fn, (to) => this.send(to.token, to.chatId, text)))?.answer;
        functions.push(
          r ? { function: fn, ok: r.ok, description: r.ok ? undefined : r.description } : { function: fn, ok: false, code: 'noGroup' },
        );
      }
      if (fn === 'miniapp') {
        const button = await this.menuButton(bot.token);
        const opens = button.ok && button.result?.type === 'web_app' && Boolean(button.result.web_app?.url);
        functions.push(
          button.ok && !opens
            ? { function: fn, ok: false, code: 'noMenuButton' }
            : { function: fn, ok: opens, description: opens ? undefined : button.description },
        );
      }
    }
    return { ok: true, username: me.result?.username ?? bot.username, functions };
  }

  /**
   * Which thread an inbound group message belongs to.
   *
   * Two ways in, and nothing else:
   *   1. `/reply <threadId> <text>` — explicit, wins over everything; the text
   *      keeps its line breaks and spaces, as a native reply's does
   *   2. a native Telegram reply to a message we sent — matched by message id,
   *      within the same numbering (`source`)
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
    source: string;
  }): Promise<{ threadId: string; text: string } | null> {
    const text = message.text;

    if (text.startsWith('/reply ')) {
      const [, threadId, replyText] = /^(\S+)\s+([\s\S]+)$/.exec(text.slice(7).trim()) ?? [];
      if (!threadId || !replyText) return null;
      const exists = await this.ds
        .getRepository(ChatThread)
        .findOne({ where: { id: threadId } })
        .catch(() => null);
      // The id as it is stored, not as it was typed: it names the socket room and is compared.
      return exists ? { threadId: exists.id, text: replyText } : null;
    }

    if (message.replyToMessageId) {
      const telegramMessageId = String(message.replyToMessageId);
      const original = await this.ds.getRepository(ChatMessage).findOne({
        where: [
          { telegramMessageId, telegramSource: message.source },
          { telegramMessageId, telegramSource: IsNull() },
        ],
        // One that says where it is from before one that does not.
        order: { telegramSource: { direction: 'ASC', nulls: 'LAST' } },
      });
      if (original) return { threadId: original.threadId, text };
    }

    return null;
  }

  /** Reply-threading target in this bot's own group: prefer the last staff message, else the last of any. */
  private async lastTelegramMessageId(threadId: string, telegramSource: string): Promise<number | null> {
    const repo = this.ds.getRepository(ChatMessage);
    const lastStaff = await repo.findOne({
      where: { threadId, telegramSource, sender: 'staff', telegramMessageId: Not(IsNull()) },
      order: { createdAt: 'DESC' },
    });
    if (lastStaff?.telegramMessageId) return Number(lastStaff.telegramMessageId);

    const lastAny = await repo.findOne({
      where: { threadId, telegramSource, telegramMessageId: Not(IsNull()) },
      order: { createdAt: 'DESC' },
    });
    return lastAny?.telegramMessageId ? Number(lastAny.telegramMessageId) : null;
  }
}
