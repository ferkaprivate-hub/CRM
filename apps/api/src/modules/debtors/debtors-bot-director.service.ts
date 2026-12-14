import { createHash, randomInt } from 'node:crypto';
import { BadRequestException, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, IsNull, Not } from 'typeorm';
import { addMonths, isMonthKey } from '@edu/core';
import {
  ATTENDANCE_CLOSES_AT,
  isLanguage,
  type DirectorBotCodeDto,
  type DirectorBotDto,
  type Language,
  type OrgType,
} from '@edu/contracts';
import { msg, translate, type MessageKey, type MessageParams } from '../../common/i18n';
import { ClockService } from '../../common/services/clock.service';
import { TenantContext } from '../../common/tenant/tenant-context';
import { TenantJobRunner } from '../../common/tenant/tenant-job.runner';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Course, DebtorsBotLink, Settings } from '../../database/entities';
import { PaymentTimelineService } from '../finance/payment-timeline.service';
import { CourseChatsService } from '../integrations/telegram/course-chats.service';
import {
  type ActiveBot,
  DEFAULT_DEBTORS_BOT,
  startLink,
  TelegramBotsService,
  type TelegramSender,
  type TelegramUpdate,
} from '../integrations/telegram/telegram-bots.service';
import { type InlineKeyboard, TelegramService } from '../integrations/telegram/telegram.service';
import { AttendanceDayService } from '../attendance/attendance-day.service';
import { debtorsMessage } from './debtors-telegram.message';
import { DebtorsService } from './debtors.service';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 8;
const CODE_LIFETIME_MS = 10 * 60_000;
const TIME = /^([01]?\d|2[0-3])[:.]([0-5]\d)$/;
const HOURS = Array.from({ length: 15 }, (_, i) => `${String(7 + i).padStart(2, '0')}:00`);

const hash = (code: string) => createHash('sha256').update(code).digest('hex');

/** A centre the chat speaks for, read on the admin connection before any tenant is known. */
interface Centre {
  organization: { id: string; type: OrgType };
  name: string;
  userId: string;
  language: Language;
}

/**
 * A course centre's director in charge of the debtors bot (the owner's
 * decisions of 2026-11-27).
 *
 * The director takes a one-time code from their profile window — 10 minutes,
 * stored hashed, dead once used — and sends it to the bot (the link fills it
 * in). That Telegram account then speaks for the centre, one account per
 * centre, until the director disconnects it or links another. From there the
 * bot offers three things: post a group's list in its Telegram chat now (or
 * every group's), set the one daily time the lists go out or switch them off,
 * and statistics — a month's paid in full / partly / not at all with the sums,
 * and everything owed so far.
 *
 * The menu belongs to the functions, not to one bot: the debtors bot offers the
 * debtors part and the attendance bot the attendance report, and one bot that
 * does both offers both, as it always did. When they are two bots the link is
 * still one — the same code works in either, and an account linked in one only
 * has to press Start in the other — and each menu points to the other bot.
 *
 * Every button and message is checked again: the account must still be the
 * active director of an active centre, or the bot treats the chat as anyone's.
 * The centre's own data is read as that organization (`TenantJobRunner`), and
 * messages to Telegram go out between transactions, as the morning sweep does.
 */
@Injectable()
export class DebtorsBotDirectorService implements OnModuleInit {
  private readonly log = new Logger(DebtorsBotDirectorService.name);
  private readonly links;
  private readonly settings;
  private readonly courses;

  constructor(
    repos: TenantRepositoryFactory,
    @InjectDataSource('admin') private readonly admin: DataSource,
    private readonly tenant: TenantContext,
    private readonly jobs: TenantJobRunner,
    private readonly clock: ClockService,
    private readonly telegram: TelegramService,
    private readonly chats: CourseChatsService,
    private readonly bots: TelegramBotsService,
    private readonly debtors: DebtorsService,
    private readonly timelines: PaymentTimelineService,
    private readonly attendance: AttendanceDayService,
  ) {
    this.links = repos.forEntity(DebtorsBotLink);
    this.settings = repos.forEntity(Settings);
    this.courses = repos.forEntity(Course);
  }

  onModuleInit(): void {
    this.bots.useDirectorControls((bot, update) => this.handle(bot, update));
  }

  // ── The website: the director's profile window ─────────────────────────

  /** The bot a code goes to: the debtors bot, or the attendance one while only that is on. */
  private async botUsername(): Promise<string> {
    const { debtors, attendance } = await this.bots.centreBots();
    return (debtors ?? attendance)?.username ?? DEFAULT_DEBTORS_BOT;
  }

  /** The bots a linked account has not started, with what each would send it. */
  private async unstarted(link: DebtorsBotLink | null): Promise<DirectorBotDto['reconnect']> {
    if (!link?.chatId) return [];
    const bots = await this.bots.centreBots();
    const out: DirectorBotDto['reconnect'] = [];
    for (const fn of ['debtors', 'attendance'] as const) {
      const bot = bots[fn];
      if (!bot || link.botIds.includes(bot.telegramId)) continue;
      const known = out.find((r) => r.username === bot.username);
      if (known) known.functions.push(fn);
      else out.push({ username: bot.username, functions: [fn] });
    }
    return out;
  }

  private async centreSettings(): Promise<Settings> {
    const row = await this.settings.findOne({ where: {} });
    if (!row) throw new BadRequestException(msg('generic.validation'));
    return row;
  }

  async status(): Promise<DirectorBotDto> {
    const [link, settings, botUsername] = await Promise.all([
      this.links.findOne({ where: {} }),
      this.centreSettings(),
      this.botUsername(),
    ]);
    return {
      botUsername,
      linked:
        link?.chatId && link.linkedAt
          ? { username: link.telegramUsername, name: link.telegramName, linkedAt: link.linkedAt.toISOString() }
          : null,
      reconnect: await this.unstarted(link),
      time: settings.debtorsTime,
      auto: settings.debtorsAuto,
    };
  }

  /** A new code replaces any earlier one; the linked account (if any) stays until the code is used. */
  async newCode(): Promise<DirectorBotCodeDto> {
    const userId = this.tenant.store?.actorId;
    if (!userId) throw new BadRequestException(msg('generic.validation'));
    const code = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
    const expiresAt = new Date(Date.now() + CODE_LIFETIME_MS);
    const existing = await this.links.findOne({ where: {} });
    if (existing) {
      await this.links.update(existing.id, { userId, codeHash: hash(code), codeExpiresAt: expiresAt });
    } else {
      await this.links.save(this.links.create({ userId, codeHash: hash(code), codeExpiresAt: expiresAt }));
    }
    return { code, link: startLink(await this.botUsername(), code), expiresAt: expiresAt.toISOString() };
  }

  async disconnect(): Promise<DirectorBotDto> {
    const link = await this.links.findOne({ where: {} });
    if (link) {
      await this.links.update(link.id, {
        chatId: null,
        telegramUsername: null,
        telegramName: null,
        linkedAt: null,
        botIds: [],
        codeHash: null,
        codeExpiresAt: null,
      });
    }
    return this.status();
  }

  async setSchedule(dto: { time?: string; auto?: boolean }): Promise<DirectorBotDto> {
    const settings = await this.centreSettings();
    const time = dto.time !== undefined ? normalizeTime(dto.time) : undefined;
    if (dto.time !== undefined && !time) throw new BadRequestException(msg('debtorsBot.badTime'));
    await this.settings.update(settings.id, {
      ...(time ? { debtorsTime: time } : {}),
      ...(dto.auto !== undefined ? { debtorsAuto: dto.auto } : {}),
    });
    return this.status();
  }

  // ── The bot ─────────────────────────────────────────────────────────────

  /** True when the update was the director's (or a code) and has been answered. */
  async handle(bot: ActiveBot, update: TelegramUpdate): Promise<boolean> {
    const { token } = bot;
    try {
      const query = update.callback_query;
      if (query?.data?.startsWith('d:')) {
        await this.onButton(bot, query);
        return true;
      }
      const message = update.message;
      if (!message?.chat || message.chat.type !== 'private' || !message.text) return false;
      const text = message.text.trim();
      const chatId = String(message.chat.id);

      // `/start CODE` from the link, or the code typed in capitals. A code
      // that is not a director's is left to the teachers' link (attendance),
      // which answers "not valid" if it is nobody's.
      const code = /^\/start\s+([A-Za-z0-9]{8})$/.exec(text)?.[1] ?? (/^[A-Z2-9]{8}$/.test(text) ? text : null);
      if (code) return await this.link(bot, chatId, message.from, code.toUpperCase());

      const centre = await this.centreOf(chatId);
      if (!centre) return false;
      const typed = bot.functions.includes('debtors') ? TIME.exec(text) : null;
      if (typed) {
        const time = `${typed[1].padStart(2, '0')}:${typed[2]}`;
        // Choosing a time means "send at it": it switches the lists back on.
        await this.jobs.run(centre.organization, () => this.saveSchedule({ time, auto: true }));
        await this.telegram.send(token, chatId, this.t(centre, 'debtorsBot.timeSet', { time }));
      }
      await this.showMenu(bot, chatId, null, centre);
      return true;
    } catch (error) {
      this.log.warn(`Debtors bot director update failed: ${String(error)}`);
      return false;
    }
  }

  private t(centre: Centre | Language, key: MessageKey, params?: MessageParams): string {
    return translate(typeof centre === 'string' ? centre : centre.language, key, params);
  }

  /** The centre this chat speaks for — only while its director is still the active director of an active centre. */
  private async centreOf(chatId: string): Promise<Centre | null> {
    const rows: { org_id: string; org_type: OrgType; org_name: string; user_id: string; language: string | null }[] =
      await this.admin.query(
        `SELECT o."id" AS org_id, o."type" AS org_type, o."name" AS org_name, u."id" AS user_id, u."language" AS language
           FROM "debtors_bot_links" l
           JOIN "organizations" o ON o."id" = l."organization_id"
           JOIN "users" u ON u."id" = l."user_id" AND u."organization_id" = l."organization_id"
          WHERE l."chat_id" = $1 AND o."status" = 'active' AND o."type" = 'course_center'
            AND u."is_director" = true AND u."status" = 'active'`,
        [chatId],
      );
    const row = rows[0];
    if (!row) return null;
    return {
      organization: { id: row.org_id, type: row.org_type },
      name: row.org_name,
      userId: row.user_id,
      language: row.language && isLanguage(row.language) ? row.language : 'uz',
    };
  }

  private async link(bot: ActiveBot, chatId: string, from: TelegramSender | undefined, code: string): Promise<boolean> {
    const rows: { id: string; org_id: string; org_name: string; language: string | null }[] = await this.admin.query(
      `SELECT l."id", o."id" AS org_id, o."name" AS org_name, u."language" AS language
         FROM "debtors_bot_links" l
         JOIN "organizations" o ON o."id" = l."organization_id"
         JOIN "users" u ON u."id" = l."user_id" AND u."organization_id" = l."organization_id"
        WHERE l."code_hash" = $1 AND l."code_expires_at" > now()
          AND o."status" = 'active' AND o."type" = 'course_center'
          AND u."is_director" = true AND u."status" = 'active'`,
      [hash(code)],
    );
    const row = rows[0];
    if (!row) return false;
    const language: Language = row.language && isLanguage(row.language) ? row.language : 'uz';
    const name = [from?.first_name, from?.last_name].filter(Boolean).join(' ').slice(0, 200) || null;
    // A Telegram account speaks for one centre: linking here frees it elsewhere.
    await this.admin.transaction(async (m) => {
      await m.query(
        `UPDATE "debtors_bot_links"
            SET "chat_id" = NULL, "linked_at" = NULL, "telegram_username" = NULL, "telegram_name" = NULL, "bot_ids" = '{}'
          WHERE "chat_id" = $1 AND "id" <> $2`,
        [chatId, row.id],
      );
      await m.query(
        `UPDATE "debtors_bot_links"
            SET "bot_ids" = CASE WHEN "chat_id" = $1 THEN "bot_ids" ELSE '{}' END,
                "chat_id" = $1, "telegram_username" = $2, "telegram_name" = $3, "linked_at" = now(),
                "code_hash" = NULL, "code_expires_at" = NULL, "updated_at" = now()
          WHERE "id" = $4`,
        [chatId, from?.username ?? null, name, row.id],
      );
    });
    await this.telegram.started(chatId, bot.telegramId);
    const key = bot.functions.includes('debtors') ? 'debtorsBot.linked' : 'attendanceBot.directorLinked';
    await this.telegram.send(bot.token, chatId, translate(language, key, { centre: row.org_name }));
    const centre = await this.centreOf(chatId);
    if (centre) await this.showMenu(bot, chatId, null, centre);
    return true;
  }

  private async onButton(bot: ActiveBot, query: NonNullable<TelegramUpdate['callback_query']>): Promise<void> {
    const { token } = bot;
    await this.telegram.call(token, 'answerCallbackQuery', { callback_query_id: query.id });
    const chatId = query.message?.chat?.id !== undefined ? String(query.message.chat.id) : null;
    if (!chatId) return;
    const messageId = query.message?.message_id ?? null;
    const centre = await this.centreOf(chatId);
    if (!centre) {
      await this.telegram.send(token, chatId, translate('uz', 'debtorsBot.notLinked') + '\n\n' + translate('ru', 'debtorsBot.notLinked'));
      return;
    }
    const [, action, arg, page] = (query.data ?? '').split(':');
    // An old message's button for something another bot does now: its menu says where.
    if (!bot.functions.includes(action === 'att' ? 'attendance' : 'debtors')) {
      await this.showMenu(bot, chatId, messageId, centre);
      return;
    }
    switch (action) {
      case 'send':
        if (!arg) await this.showGroups(token, chatId, messageId, centre);
        else await this.sendLists(token, chatId, centre, arg);
        return;
      case 'time':
        if (arg) {
          const time = `${arg.padStart(2, '0')}:00`;
          if (TIME.test(time)) await this.jobs.run(centre.organization, () => this.saveSchedule({ time, auto: true }));
        }
        await this.showTime(token, chatId, messageId, centre);
        return;
      case 'auto':
        await this.jobs.run(centre.organization, () => this.saveSchedule({ auto: arg === 'on' }));
        await this.showTime(token, chatId, messageId, centre);
        return;
      case 'stats':
        await this.showStats(token, chatId, messageId, centre, arg);
        return;
      case 'att':
        await this.showAttendance(token, chatId, messageId, centre, arg, page);
        return;
      default:
        await this.showMenu(bot, chatId, messageId, centre);
    }
  }

  private async saveSchedule(patch: { time?: string; auto?: boolean }): Promise<Settings> {
    const settings = await this.centreSettings();
    await this.settings.update(settings.id, {
      ...(patch.time ? { debtorsTime: patch.time } : {}),
      ...(patch.auto !== undefined ? { debtorsAuto: patch.auto } : {}),
    });
    return { ...settings, ...(patch.time ? { debtorsTime: patch.time } : {}), ...(patch.auto !== undefined ? { debtorsAuto: patch.auto } : {}) };
  }

  /** Edit the message the button sat on; send a new one when there is none to edit. */
  private async show(token: string, chatId: string, messageId: number | null, text: string, keyboard: InlineKeyboard): Promise<void> {
    if (messageId) {
      const r = await this.telegram.call(token, 'editMessageText', { chat_id: chatId, message_id: messageId, text, reply_markup: keyboard });
      if (r.ok || /not modified/i.test(r.description ?? '')) return;
    }
    await this.telegram.send(token, chatId, text, { keyboard });
  }

  /** What this bot does for the director, and a way to the other bot for what that one does. */
  private async showMenu(bot: ActiveBot, chatId: string, messageId: number | null, centre: Centre): Promise<void> {
    const others = await this.bots.centreBots();
    const rows: InlineKeyboard['inline_keyboard'] = [];
    let text: string;
    if (bot.functions.includes('debtors')) {
      const settings = await this.jobs.run(centre.organization, () => this.centreSettings());
      text = settings.debtorsAuto
        ? this.t(centre, 'debtorsBot.menuOn', { centre: centre.name, time: settings.debtorsTime })
        : this.t(centre, 'debtorsBot.menuOff', { centre: centre.name });
      rows.push(
        [{ text: this.t(centre, 'debtorsBot.btnSend'), callback_data: 'd:send' }],
        [{ text: this.t(centre, 'debtorsBot.btnTime'), callback_data: 'd:time' }],
        [{ text: this.t(centre, 'debtorsBot.btnStats'), callback_data: 'd:stats' }],
      );
    } else {
      text = this.t(centre, 'attendanceBot.menu', { centre: centre.name, time: ATTENDANCE_CLOSES_AT });
    }
    if (bot.functions.includes('attendance')) {
      rows.push([{ text: this.t(centre, 'debtorsBot.btnAttendance'), callback_data: 'd:att' }]);
    } else if (others.attendance) {
      const { username } = others.attendance;
      rows.push([{ text: this.t(centre, 'debtorsBot.btnAttendanceAt', { bot: username }), url: startLink(username) }]);
    }
    if (!bot.functions.includes('debtors') && others.debtors) {
      const { username } = others.debtors;
      rows.push([{ text: this.t(centre, 'debtorsBot.btnDebtorsAt', { bot: username }), url: startLink(username) }]);
    }
    await this.show(bot.token, chatId, messageId, text, { inline_keyboard: rows });
  }

  private back(centre: Centre) {
    return [{ text: this.t(centre, 'debtorsBot.btnMenu'), callback_data: 'd:menu' }];
  }

  /** Groups that can receive a list: a Telegram chat, and not ended. */
  private async liveGroups(): Promise<Course[]> {
    const today = this.clock.today();
    const rows = await this.courses.find({ where: { telegramChatId: Not(IsNull()) }, order: { name: 'ASC' } });
    return rows.filter((c) => !c.endDate || c.endDate >= today);
  }

  private async showGroups(token: string, chatId: string, messageId: number | null, centre: Centre): Promise<void> {
    const groups = await this.jobs.run(centre.organization, () => this.liveGroups());
    if (groups.length === 0) {
      await this.show(token, chatId, messageId, this.t(centre, 'debtorsBot.noGroups'), { inline_keyboard: [this.back(centre)] });
      return;
    }
    await this.show(token, chatId, messageId, this.t(centre, 'debtorsBot.pickGroup'), {
      inline_keyboard: [
        [{ text: this.t(centre, 'debtorsBot.btnAll'), callback_data: 'd:send:all' }],
        // Telegram allows 100 buttons; 60 groups with a chat is far beyond a centre.
        ...groups.slice(0, 60).map((g) => [{ text: g.name.slice(0, 60), callback_data: `d:send:${g.id}` }]),
        this.back(centre),
      ],
    });
  }

  /** Post now, in each chosen group's own chat — the same list as the automatic one. */
  private async sendLists(token: string, chatId: string, centre: Centre, which: string): Promise<void> {
    const today = this.clock.today();
    const plan = await this.jobs.run(centre.organization, async () => {
      const groups = (await this.liveGroups()).filter((g) => which === 'all' || g.id === which);
      const { groups: owing } = await this.debtors.warnings();
      const byCourse = new Map(owing.map((g) => [g.courseId, g]));
      return groups.map((g) => ({ id: g.id, name: g.name, chatId: g.telegramChatId as string, list: byCourse.get(g.id) ?? null }));
    });
    const lines: string[] = [];
    let sent = 0;
    let empty = 0;
    let failed = 0;
    for (const item of plan) {
      if (!item.list || item.list.students.length === 0) {
        empty++;
        lines.push(this.t(centre, 'debtorsBot.emptyOne', { group: item.name }));
        continue;
      }
      const r = await this.chats.post(
        centre.organization,
        { id: item.id, chat: 'telegramChatId' },
        { token, chatId: item.chatId },
        debtorsMessage(item.list, today).map((part) => (to) => this.telegram.send(to.token, to.chatId, part)),
      );
      if (r.ok) {
        sent++;
        lines.push(this.t(centre, 'debtorsBot.sentOne', { group: item.name }));
      } else {
        failed++;
        lines.push(this.t(centre, 'debtorsBot.failedOne', { group: item.name, reason: r.description ?? '—' }));
      }
    }
    const summary = plan.length > 1 ? `${this.t(centre, 'debtorsBot.sentAll', { sent, empty, failed })}\n\n` : '';
    const body = plan.length === 0 ? this.t(centre, 'debtorsBot.noGroups') : summary + lines.join('\n');
    await this.telegram.send(token, chatId, body.slice(0, 4000), { keyboard: { inline_keyboard: [this.back(centre)] } });
  }

  private async showTime(token: string, chatId: string, messageId: number | null, centre: Centre): Promise<void> {
    const settings = await this.jobs.run(centre.organization, () => this.centreSettings());
    const rows: InlineKeyboard['inline_keyboard'] = [];
    for (let i = 0; i < HOURS.length; i += 5) {
      rows.push(
        HOURS.slice(i, i + 5).map((h) => ({
          text: settings.debtorsAuto && h === settings.debtorsTime ? `✅ ${h}` : h,
          callback_data: `d:time:${h.slice(0, 2)}`,
        })),
      );
    }
    rows.push([
      settings.debtorsAuto
        ? { text: this.t(centre, 'debtorsBot.btnAutoOff'), callback_data: 'd:auto:off' }
        : { text: this.t(centre, 'debtorsBot.btnAutoOn'), callback_data: 'd:auto:on' },
    ]);
    rows.push(this.back(centre));
    const text = settings.debtorsAuto
      ? this.t(centre, 'debtorsBot.timePrompt', { time: settings.debtorsTime })
      : this.t(centre, 'debtorsBot.autoIsOff');
    await this.show(token, chatId, messageId, text, { inline_keyboard: rows });
  }

  private async showStats(token: string, chatId: string, messageId: number | null, centre: Centre, arg?: string): Promise<void> {
    const current = this.clock.currentMonthKey();
    const nav: InlineKeyboard['inline_keyboard'] = [];
    let text: string;
    if (arg === 'total') {
      const summary = await this.jobs.run(centre.organization, async () => (await this.debtors.find({ mode: 'total', pageSize: 1 })).summary);
      text = this.t(centre, 'debtorsBot.statsTotal', { students: summary.students, owed: money(summary.totalOwed, centre.language) });
      nav.push([{ text: this.t(centre, 'debtorsBot.btnThisMonth'), callback_data: 'd:stats' }]);
    } else {
      const month = arg && isMonthKey(arg) && arg <= current ? arg : current;
      const s = await this.jobs.run(centre.organization, () => this.monthStats(month));
      text = this.t(centre, 'debtorsBot.statsMonth', {
        month: monthName(month, centre.language),
        full: s.full,
        partial: s.partial,
        none: s.none,
        billed: money(s.billed, centre.language),
        collected: money(s.collected, centre.language),
        owed: money(s.owed, centre.language),
      });
      const prev = addMonths(month, -1);
      const next = addMonths(month, 1);
      nav.push([
        { text: `◀ ${monthName(prev, centre.language)}`, callback_data: `d:stats:${prev}` },
        ...(next <= current ? [{ text: `${monthName(next, centre.language)} ▶`, callback_data: `d:stats:${next}` }] : []),
      ]);
      nav.push([{ text: this.t(centre, 'debtorsBot.btnTotal'), callback_data: 'd:stats:total' }]);
    }
    nav.push(this.back(centre));
    await this.show(token, chatId, messageId, text, { inline_keyboard: nav });
  }

  /**
   * The month's attendance discipline (the owner's decisions of 2026-12-12):
   * per teacher, lessons skipped (no attendance by 21:00) out of lessons
   * closed, then each skipped lesson, "filled later" where staff filled it
   * afterwards. This month first, stepping back like the statistics; long
   * months are cut into pages that stay within Telegram's 4096 characters.
   */
  private async showAttendance(
    token: string,
    chatId: string,
    messageId: number | null,
    centre: Centre,
    arg?: string,
    pageArg?: string,
  ): Promise<void> {
    const current = this.clock.currentMonthKey();
    const month = arg && isMonthKey(arg) && arg <= current ? arg : current;
    const language = centre.language;
    const report = await this.jobs.run(centre.organization, () => this.attendance.month(month, this.t(centre, 'attendance.noTeacher')));
    const title = this.t(centre, 'attendanceReport.title', { centre: centre.name, month: monthName(month, language) });
    const head: string[] = [];
    if (report.teachers.length === 0) head.push(this.t(centre, 'attendanceReport.empty'));
    else {
      head.push(this.t(centre, 'attendanceReport.byTeacher'));
      for (const t of report.teachers) {
        head.push(this.t(centre, 'attendanceReport.teacherLine', { teacher: t.name, skipped: t.skipped, total: t.total }));
      }
      head.push('');
      if (report.skipped.length === 0) head.push(this.t(centre, 'attendanceReport.noSkips'));
      else head.push(this.t(centre, 'attendanceReport.details'));
    }
    const details = report.skipped.map(
      (s) =>
        this.t(centre, 'attendanceReport.detailLine', {
          date: `${s.date.slice(8, 10)}.${s.date.slice(5, 7)}`,
          group: s.courseName,
          time: `${s.startTime}–${s.endTime}`,
          teacher: s.teacherName,
        }) + (s.filledLater ? this.t(centre, 'attendanceReport.filledLater') : ''),
    );
    const pages = pageLines([...head, ...details], ATTENDANCE_PAGE_CHARS);
    const page = Math.min(Math.max(Number(pageArg) || 1, 1), pages.length);
    const footer = pages.length > 1 ? `\n\n${this.t(centre, 'attendanceReport.page', { page, pages: pages.length })}` : '';
    const text = `${title}\n\n${pages[page - 1].join('\n')}${footer}`;

    const nav: InlineKeyboard['inline_keyboard'] = [];
    if (pages.length > 1) {
      nav.push([
        ...(page > 1 ? [{ text: this.t(centre, 'attendanceReport.btnOlder'), callback_data: `d:att:${month}:${page - 1}` }] : []),
        ...(page < pages.length ? [{ text: this.t(centre, 'attendanceReport.btnNewer'), callback_data: `d:att:${month}:${page + 1}` }] : []),
      ]);
    }
    const prev = addMonths(month, -1);
    const next = addMonths(month, 1);
    nav.push([
      { text: `◀ ${monthName(prev, language)}`, callback_data: `d:att:${prev}` },
      ...(next <= current ? [{ text: `${monthName(next, language)} ▶`, callback_data: `d:att:${next}` }] : []),
    ]);
    nav.push(this.back(centre));
    await this.show(token, chatId, messageId, text, { inline_keyboard: nav });
  }

  /**
   * One month across the centre, by student: paid in full (nothing left to
   * pay), partly, or not at all; and the sums billed, collected and still owed.
   * The timeline engine's figures, so they match the Debtors and Payments pages.
   */
  private async monthStats(month: string) {
    const timelines = await this.timelines.build({}, month);
    const byStudent = new Map<string, { billed: number; paid: number; owed: number }>();
    for (const t of timelines) {
      for (const e of t.entries) {
        if (e.monthKey !== month) continue;
        const s = byStudent.get(t.studentId) ?? { billed: 0, paid: 0, owed: 0 };
        s.billed += e.amount;
        s.paid += e.amountPaid;
        s.owed += e.owed;
        byStudent.set(t.studentId, s);
      }
    }
    let full = 0;
    let partial = 0;
    let none = 0;
    let billed = 0;
    let collected = 0;
    let owed = 0;
    for (const s of byStudent.values()) {
      // A month that costs nothing (fee 0, scholarship, 100% discount) is
      // neither "paid in full" nor owed: leave it out of the counts.
      if (s.billed <= 0 && s.paid <= 0) continue;
      billed += s.billed;
      collected += s.paid;
      owed += s.owed;
      if (s.owed <= 0) full++;
      else if (s.paid > 0) partial++;
      else none++;
    }
    return { full, partial, none, billed, collected, owed };
  }
}

/** Telegram allows 4096 characters a message; the title and page line take the rest. */
const ATTENDANCE_PAGE_CHARS = 3500;

/** Lines cut into pages of at most `limit` characters, never splitting a line; always one page. */
function pageLines(lines: string[], limit: number): string[][] {
  const pages: string[][] = [[]];
  let size = 0;
  for (const line of lines) {
    const current = pages[pages.length - 1];
    if (current.length > 0 && size + line.length + 1 > limit) {
      pages.push([line]);
      size = line.length;
    } else {
      current.push(line);
      size += line.length + 1;
    }
  }
  return pages;
}

/** `9:5`-style input is refused; `9:05`, `09.05` and `09:05` all become `09:05`. */
function normalizeTime(value: string): string | null {
  const m = TIME.exec(value.trim());
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : null;
}

const UZ_MONTHS = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];

function monthName(month: string, language: Language): string {
  const index = Number(month.slice(5, 7)) - 1;
  if (language === 'uz') return `${UZ_MONTHS[index]} ${month.slice(0, 4)}`;
  const date = new Date(Date.UTC(Number(month.slice(0, 4)), index, 15));
  const name = new Intl.DateTimeFormat(language === 'ru' ? 'ru-RU' : 'en-GB', { month: 'long', timeZone: 'UTC' }).format(date);
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${month.slice(0, 4)}`;
}

function money(amount: number, language: Language): string {
  const digits = String(Math.round(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${digits} ${language === 'ru' ? 'сум' : language === 'en' ? 'UZS' : 'so‘m'}`;
}
