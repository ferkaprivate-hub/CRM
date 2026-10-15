import { timingSafeEqual } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, IsNull, Not } from 'typeorm';
import { ENV } from '../../../config/config.module';
import type { Env } from '../../../config/env';
import { ChatMessage, ChatThread, TelegramSettings } from '../../../database/entities';

export interface TelegramConfig {
  botToken: string | null;
  groupChatId: string | null;
  leadsChatId: string | null;
  webhookSecret: string | null;
  webhookUrl: string | null;
}

/**
 * The Telegram bridge.
 *
 * Credentials live in `telegram_settings`, AES-256-GCM encrypted at rest. In
 * the old schema they sat in plaintext in a table the anonymous key could read,
 * which published the bot token to every browser that loaded the app. Nothing
 * here is ever serialized to a client — the admin endpoint returns only
 * `{ configured, groupChatId, webhookUrl }`.
 */
@Injectable()
export class TelegramService {
  private readonly logger = new Logger(TelegramService.name);

  constructor(
    @InjectDataSource('admin') private readonly ds: DataSource,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /**
   * Settings row, falling back to the environment.
   *
   * `select: false` on the encrypted columns means they must be asked for
   * explicitly, so an ordinary find can never accidentally load the token.
   */
  async config(): Promise<TelegramConfig> {
    const row = await this.ds
      .getRepository(TelegramSettings)
      .createQueryBuilder('t')
      .addSelect(['t.botToken', 't.webhookSecret'])
      .orderBy('t.createdAt', 'ASC')
      .getOne();

    return {
      botToken: row?.botToken ?? this.env.TELEGRAM_BOT_TOKEN ?? null,
      groupChatId: row?.groupChatId ?? this.env.TELEGRAM_GROUP_CHAT_ID ?? null,
      leadsChatId: row?.leadsChatId ?? this.env.TELEGRAM_LEADS_CHAT_ID ?? null,
      webhookSecret: row?.webhookSecret ?? this.env.TELEGRAM_WEBHOOK_SECRET ?? null,
      webhookUrl: row?.webhookUrl ?? this.env.TELEGRAM_WEBHOOK_URL ?? null,
    };
  }

  async isConfigured(): Promise<boolean> {
    const c = await this.config();
    return Boolean(c.botToken && c.groupChatId);
  }

  /** Upsert the single settings row. Values are encrypted by the transformer. */
  async saveConfig(patch: Partial<TelegramConfig>): Promise<void> {
    const repo = this.ds.getRepository(TelegramSettings);
    const existing = await repo.findOne({ where: {}, order: { createdAt: 'ASC' } });
    if (existing) {
      await repo.update(existing.id, patch);
    } else {
      await repo.save(repo.create(patch));
    }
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

  private api(botToken: string, method: string): string {
    return `https://api.telegram.org/bot${botToken}/${method}`;
  }

  /**
   * Post a visitor message into the group.
   *
   * Never throws: an outage at Telegram must not fail the user's send. The
   * message is already saved by the time this runs.
   */
  async sendToGroup(
    text: string,
    replyToMessageId?: number | null,
  ): Promise<{ messageId: number | null }> {
    const { botToken, groupChatId } = await this.config();
    if (!botToken || !groupChatId) return { messageId: null };
    return this.sendText(botToken, groupChatId, text, { html: true, replyToMessageId });
  }

  /**
   * Post a new sales lead into the leads group.
   *
   * Plain text, not Markdown: a lead's words are typed by a stranger on a
   * public form, and one stray `_` or `*` makes Telegram reject a Markdown
   * message outright — losing the very lead it was meant to announce.
   * Never throws, for the same reason `sendToGroup` does not.
   */
  async sendToLeadsGroup(text: string): Promise<{ messageId: number | null }> {
    const { botToken, leadsChatId } = await this.config();
    if (!botToken || !leadsChatId) return { messageId: null };
    return this.sendText(botToken, leadsChatId, text, { html: false });
  }

  /**
   * Post a short test line to one of the two groups and report Telegram's own
   * answer. "Saved" proves nothing about whether the bot is actually in the
   * group; this does, and Telegram's description ("chat not found", "bot is
   * not a member") says what to fix.
   */
  async testSend(target: 'support' | 'leads'): Promise<{ ok: boolean; description?: string }> {
    const c = await this.config();
    const chatId = target === 'support' ? c.groupChatId : c.leadsChatId;
    if (!c.botToken) return { ok: false, description: 'No bot token is set.' };
    if (!chatId) return { ok: false, description: 'No chat ID is set for this group.' };
    const text =
      target === 'support'
        ? 'Eduway test: live chat messages will arrive in this group.'
        : 'Eduway test: new CRM leads will arrive in this group.';
    try {
      const res = await fetch(this.api(c.botToken, 'sendMessage'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text }),
      });
      const body = (await res.json()) as { ok?: boolean; description?: string };
      return { ok: Boolean(body.ok), description: body.description };
    } catch (error) {
      return { ok: false, description: (error as Error).message };
    }
  }

  private async sendText(
    botToken: string,
    chatId: string,
    text: string,
    opts: { html: boolean; replyToMessageId?: number | null },
  ): Promise<{ messageId: number | null }> {
    try {
      const res = await fetch(this.api(botToken, 'sendMessage'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          // HTML, never Markdown: the caller escapes the user's text, and an
          // unmatched `_` or `*` in a message makes Telegram refuse a
          // Markdown message outright, losing it.
          ...(opts.html ? { parse_mode: 'HTML' } : {}),
          ...(opts.replyToMessageId ? { reply_to_message_id: opts.replyToMessageId } : {}),
        }),
      });
      const body = (await res.json()) as { ok?: boolean; result?: { message_id?: number } };
      return { messageId: body.ok ? (body.result?.message_id ?? null) : null };
    } catch (error) {
      this.logger.warn(`Telegram send failed: ${(error as Error).message}`);
      return { messageId: null };
    }
  }

  /** Register the webhook with Telegram, including the secret token. */
  async registerWebhook(url: string, secret: string): Promise<{ ok: boolean; description?: string }> {
    const { botToken } = await this.config();
    if (!botToken) return { ok: false, description: 'No bot token configured.' };

    const res = await fetch(this.api(botToken, 'setWebhook'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url,
        secret_token: secret,
        allowed_updates: ['message', 'edited_message'],
      }),
    });
    const body = (await res.json()) as { ok?: boolean; description?: string };
    return { ok: Boolean(body.ok), description: body.description };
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
