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

    try {
      const res = await fetch(this.api(botToken, 'sendMessage'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: groupChatId,
          text,
          parse_mode: 'Markdown',
          ...(replyToMessageId ? { reply_to_message_id: replyToMessageId } : {}),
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
   * Three strategies, reproduced from the original edge function in the same
   * order of precedence:
   *   1. `/reply <threadId> <text>` — explicit, wins over everything
   *   2. a native Telegram reply to a message we sent — matched by message id
   *   3. a plain message — attributed to the most recently active open thread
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

    if (text.startsWith('/')) return null;

    const recent = await this.ds.getRepository(ChatThread).findOne({
      where: { status: 'open' },
      order: { lastMessageAt: 'DESC' },
    });
    return recent ? { threadId: recent.id, text } : null;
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
