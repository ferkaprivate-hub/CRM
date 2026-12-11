import { createHash, randomInt } from 'node:crypto';
import { ForbiddenException, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { isLanguage, type DirectorBotCodeDto, type Language, type TeacherBotDto } from '@edu/contracts';
import { msg, translate } from '../../common/i18n';
import { TenantContext } from '../../common/tenant/tenant-context';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Teacher, TeacherBotLink } from '../../database/entities';
import {
  DEFAULT_DEBTORS_BOT,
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
 * and sends it to the centre bot, or opens `t.me/<bot>?start=<code>`.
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
    this.bots.useTeacherControls((token, update) => this.handle(token, update));
  }

  // ── The website: the teacher's profile window ─────────────────────────

  async botUsername(): Promise<string> {
    const config = await this.telegram.config();
    return (config.debtorsBotToken ? config.debtorsBotUsername : null) ?? DEFAULT_DEBTORS_BOT;
  }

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
    const [link, botUsername] = await Promise.all([this.links.findOne({ where: { userId } }), this.botUsername()]);
    return {
      botUsername,
      linked:
        link?.chatId && link.linkedAt
          ? { username: link.telegramUsername, name: link.telegramName, linkedAt: link.linkedAt.toISOString() }
          : null,
    };
  }

  /** A new code replaces any earlier one; the linked account (if any) stays until the code is used. */
  async newCode(): Promise<DirectorBotCodeDto> {
    const userId = await this.me();
    const code = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
    const expiresAt = new Date(Date.now() + CODE_LIFETIME_MS);
    const existing = await this.links.findOne({ where: { userId } });
    if (existing) await this.links.update(existing.id, { codeHash: hash(code), codeExpiresAt: expiresAt });
    else await this.links.save(this.links.create({ userId, codeHash: hash(code), codeExpiresAt: expiresAt }));
    return { code, link: `https://t.me/${await this.botUsername()}?start=${code}`, expiresAt: expiresAt.toISOString() };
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
        codeHash: null,
        codeExpiresAt: null,
      });
    }
    return this.status();
  }

  // ── The bot ─────────────────────────────────────────────────────────────

  /** True when the update was a code or a linked teacher's message, and has been answered. */
  async handle(token: string, update: TelegramUpdate): Promise<boolean> {
    try {
      const message = update.message;
      if (!message?.chat || message.chat.type !== 'private' || !message.text) return false;
      const text = message.text.trim();
      const chatId = String(message.chat.id);
      const code = /^\/start\s+([A-Za-z0-9]{8})$/.exec(text)?.[1] ?? (/^[A-Z2-9]{8}$/.test(text) ? text : null);
      if (code) {
        await this.link(token, chatId, message.from, code.toUpperCase());
        return true;
      }
      const teachers = await this.teachersOf(chatId);
      if (teachers.length === 0) return false;
      const language = teachers[0].language;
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

  private async link(token: string, chatId: string, from: TelegramSender | undefined, code: string): Promise<void> {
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
    const name = [from?.first_name, from?.last_name].filter(Boolean).join(' ').slice(0, 200) || null;
    await this.admin.query(
      `UPDATE "teacher_bot_links"
          SET "chat_id" = $1, "telegram_username" = $2, "telegram_name" = $3, "telegram_language" = $4,
              "linked_at" = now(), "code_hash" = NULL, "code_expires_at" = NULL, "updated_at" = now()
        WHERE "id" = $5`,
      [chatId, from?.username ?? null, name, isLanguage(telegramLanguage) ? telegramLanguage : null, row.id],
    );
    const language: Language =
      [row.language, telegramLanguage].find((l): l is Language => isLanguage(l)) ?? 'uz';
    await this.telegram.send(token, chatId, translate(language, 'teacherBot.linked', { name: row.name, centre: row.centre }), {
      keyboard: await this.bots.openEduWay(language),
    });
  }
}
