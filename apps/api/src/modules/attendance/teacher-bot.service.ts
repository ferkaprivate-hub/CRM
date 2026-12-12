import { createHash, randomInt } from 'node:crypto';
import { ConflictException, ForbiddenException, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { isLanguage, type DirectorBotCodeDto, type Language, type TeacherBotDto } from '@edu/contracts';
import { msg, translate } from '../../common/i18n';
import { TenantContext } from '../../common/tenant/tenant-context';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Teacher, TeacherBotLink } from '../../database/entities';
import {
  type ActiveBot,
  startLink,
  TelegramBotsService,
  type TelegramSender,
  type TelegramUpdate,
} from '../integrations/telegram/telegram-bots.service';
import { TelegramService } from '../integrations/telegram/telegram.service';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 8;
const CODE_LIFETIME_MS = 10 * 60_000;

const hash = (code: string) => createHash('sha256').update(code).digest('hex');

/** A teacher account this chat is linked to, read on the admin connection. */
interface LinkedTeacher {
  name: string;
  centre: string;
  language: Language;
}

/**
 * A course centre teacher's Telegram, for the attendance reminders (the
 * owner's decisions of 2026-12-12). The same pattern as the director's link
 * (`DebtorsBotDirectorService`): in their own profile window the teacher takes
 * a one-time code — 8 characters, 10 minutes, stored hashed, dead once used —
 * and sends it to the attendance bot, or opens `t.me/<bot>?start=<code>`.
 *
 * One Telegram account per teacher account: linking again replaces it, and the
 * teacher can unlink it. One Telegram account may be linked by the same person
 * at two centres, so the chat is not unique. Every message is checked again:
 * still an active teacher account of an active centre, with an active teacher
 * record, or the bot treats the chat as anyone's. The bot answers in the
 * teacher's EduWay language, else the language their Telegram was in.
 *
 * The bot offers the update to the director's controls first: a code that is
 * not a director's comes here, and here alone answers "not valid".
 *
 * The link survives attendance moving to another bot, but a bot cannot write
 * to someone who never started it. Until the teacher opens the new one
 * (`reconnect`), their reminders come to EduWay's bell alone; their profile
 * window says so, and so does the old bot when they write to it there.
 */
@Injectable()
export class TeacherBotService implements OnModuleInit {
  private readonly log = new Logger(TeacherBotService.name);
  private readonly links;
  private readonly teachers;

  constructor(
    repos: TenantRepositoryFactory,
    @InjectDataSource('admin') private readonly admin: DataSource,
    private readonly tenant: TenantContext,
    private readonly telegram: TelegramService,
    private readonly bots: TelegramBotsService,
  ) {
    this.links = repos.forEntity(TeacherBotLink);
    this.teachers = repos.forEntity(Teacher);
  }

  onModuleInit(): void {
    this.bots.useTeacherControls((bot, update) => this.handle(bot, update));
  }

  // ── The website: the teacher's profile window ─────────────────────────

  /** The signed-in teacher account, which must have a teacher record here. */
  private async me(): Promise<string> {
    const userId = this.tenant.store?.actorId;
    if (!userId || this.tenant.role !== 'teacher' || !(await this.teachers.exists({ userId }))) {
      throw new ForbiddenException(msg('teacherBot.notTeacher'));
    }
    return userId;
  }

  async status(): Promise<TeacherBotDto> {
    const userId = await this.me();
    const [link, { attendance }] = await Promise.all([this.links.findOne({ where: { userId } }), this.bots.centreBots()]);
    return {
      botUsername: attendance?.username ?? null,
      linked:
        link?.chatId && link.linkedAt
          ? { username: link.telegramUsername, name: link.telegramName, linkedAt: link.linkedAt.toISOString() }
          : null,
      reconnect: Boolean(link?.chatId && attendance && !link.botIds.includes(attendance.telegramId)),
    };
  }

  /** A new code replaces any earlier one; the linked account (if any) stays until the code is used. */
  async newCode(): Promise<DirectorBotCodeDto> {
    const userId = await this.me();
    const { attendance } = await this.bots.centreBots();
    if (!attendance) throw new ConflictException(msg('teacherBot.off'));
    const code = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
    const expiresAt = new Date(Date.now() + CODE_LIFETIME_MS);
    const existing = await this.links.findOne({ where: { userId } });
    if (existing) await this.links.update(existing.id, { codeHash: hash(code), codeExpiresAt: expiresAt });
    else await this.links.save(this.links.create({ userId, codeHash: hash(code), codeExpiresAt: expiresAt }));
    return { code, link: startLink(attendance.username, code), expiresAt: expiresAt.toISOString() };
  }

  async disconnect(): Promise<TeacherBotDto> {
    const userId = await this.me();
    const link = await this.links.findOne({ where: { userId } });
    if (link) {
      await this.links.update(link.id, {
        chatId: null,
        telegramUsername: null,
        telegramName: null,
        telegramLanguage: null,
        linkedAt: null,
        botIds: [],
        codeHash: null,
        codeExpiresAt: null,
      });
    }
    return this.status();
  }

  // ── The bot ─────────────────────────────────────────────────────────────

  /** True when the update was a code or a linked teacher's message, and has been answered. */
  async handle(bot: ActiveBot, update: TelegramUpdate): Promise<boolean> {
    const { token } = bot;
    try {
      const message = update.message;
      if (!message?.chat || message.chat.type !== 'private' || !message.text) return false;
      const text = message.text.trim();
      const chatId = String(message.chat.id);
      const code = /^\/start\s+([A-Za-z0-9]{8})$/.exec(text)?.[1] ?? (/^[A-Z2-9]{8}$/.test(text) ? text : null);
      if (code) {
        await this.link(bot, chatId, message.from, code.toUpperCase());
        return true;
      }
      const teachers = await this.teachersOf(chatId);
      if (teachers.length === 0) return false;
      const language = teachers[0].language;
      if (!bot.functions.includes('attendance')) return await this.sendElsewhere(token, chatId, language);
      const who = teachers.map((t) => `${t.name} (${t.centre})`).join(', ');
      await this.telegram.send(token, chatId, translate(language, 'teacherBot.status', { who }), {
        keyboard: await this.bots.openEduWay(language),
      });
      return true;
    } catch (error) {
      this.log.warn(`Teacher bot update failed: ${String(error)}`);
      return false;
    }
  }

  /**
   * A teacher wrote to a bot that does not do attendance (any more): say which
   * one does, with a button that opens it — carrying their code, if that is
   * what they sent. False when none does, and the bot answers as to anyone.
   */
  private async sendElsewhere(token: string, chatId: string, language: Language, code?: string): Promise<boolean> {
    const { attendance } = await this.bots.centreBots();
    if (!attendance) return false;
    await this.telegram.send(token, chatId, translate(language, 'teacherBot.elsewhere', { bot: attendance.username }), {
      keyboard: {
        inline_keyboard: [
          [{ text: translate(language, 'teacherBot.open', { bot: attendance.username }), url: startLink(attendance.username, code) }],
        ],
      },
    });
    return true;
  }

  /** The teacher accounts this chat gets reminders for, while each is still teaching at an active centre. */
  private async teachersOf(chatId: string): Promise<LinkedTeacher[]> {
    const rows: { name: string; centre: string; language: string | null; telegram_language: string | null }[] =
      await this.admin.query(
        `SELECT u."full_name" AS name, o."name" AS centre, u."language" AS language, l."telegram_language" AS telegram_language
           FROM "teacher_bot_links" l
           JOIN "organizations" o ON o."id" = l."organization_id"
           JOIN "users" u ON u."id" = l."user_id" AND u."organization_id" = l."organization_id"
          WHERE l."chat_id" = $1 AND o."status" = 'active' AND o."type" = 'course_center'
            AND u."role" = 'teacher' AND u."status" = 'active'
            AND EXISTS (SELECT 1 FROM "teachers" t
                         WHERE t."user_id" = u."id" AND t."organization_id" = u."organization_id" AND t."status" = 'active')
          ORDER BY l."linked_at" DESC`,
        [chatId],
      );
    return rows.map((r) => ({
      name: r.name,
      centre: r.centre,
      language: [r.language, r.telegram_language].find((l): l is Language => isLanguage(l)) ?? 'uz',
    }));
  }

  private async link(bot: ActiveBot, chatId: string, from: TelegramSender | undefined, code: string): Promise<void> {
    const { token } = bot;
    const rows: { id: string; centre: string; name: string; language: string | null }[] = await this.admin.query(
      `SELECT l."id", o."name" AS centre, u."full_name" AS name, u."language" AS language
         FROM "teacher_bot_links" l
         JOIN "organizations" o ON o."id" = l."organization_id"
         JOIN "users" u ON u."id" = l."user_id" AND u."organization_id" = l."organization_id"
        WHERE l."code_hash" = $1 AND l."code_expires_at" > now()
          AND o."status" = 'active' AND o."type" = 'course_center'
          AND u."role" = 'teacher' AND u."status" = 'active'`,
      [hash(code)],
    );
    const row = rows[0];
    const telegramLanguage = from?.language_code?.slice(0, 2).toLowerCase() ?? null;
    if (!row) {
      const language: Language = isLanguage(telegramLanguage) ? telegramLanguage : 'uz';
      const others = (['uz', 'ru'] as const).filter((l) => l !== language);
      const text = [language, ...others].map((l) => translate(l, 'debtorsBot.codeBad')).join('\n\n');
      await this.telegram.send(token, chatId, text);
      return;
    }
    const language: Language =
      [row.language, telegramLanguage].find((l): l is Language => isLanguage(l)) ?? 'uz';
    if (!bot.functions.includes('attendance')) {
      const sent = await this.sendElsewhere(token, chatId, language, code);
      if (!sent) await this.telegram.send(token, chatId, translate(language, 'teacherBot.off'));
      return;
    }
    const name = [from?.first_name, from?.last_name].filter(Boolean).join(' ').slice(0, 200) || null;
    await this.admin.query(
      `UPDATE "teacher_bot_links"
          SET "bot_ids" = CASE WHEN "chat_id" = $1 THEN "bot_ids" ELSE '{}' END,
              "chat_id" = $1, "telegram_username" = $2, "telegram_name" = $3, "telegram_language" = $4,
              "linked_at" = now(), "code_hash" = NULL, "code_expires_at" = NULL, "updated_at" = now()
        WHERE "id" = $5`,
      [chatId, from?.username ?? null, name, isLanguage(telegramLanguage) ? telegramLanguage : null, row.id],
    );
    await this.telegram.started(chatId, bot.telegramId);
    await this.telegram.send(token, chatId, translate(language, 'teacherBot.linked', { name: row.name, centre: row.centre }), {
      keyboard: await this.bots.openEduWay(language),
    });
  }
}
