import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ATTENDANCE_CLOSES_AT, type DateOnly, type Language, type OrgType } from '@edu/contracts';
import { translate, type MessageKey, type MessageParams } from '../../common/i18n';
import { ClockService } from '../../common/services/clock.service';
import { TenantJobRunner } from '../../common/tenant/tenant-job.runner';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';
import { dottedDate } from '../schedules/lesson-dates';
import { NotificationsService } from '../notifications/notifications.service';
import { CourseChatsService } from '../integrations/telegram/course-chats.service';
import { TelegramBotsService } from '../integrations/telegram/telegram-bots.service';
import { type BotRecord, TelegramService } from '../integrations/telegram/telegram.service';
import { AttendanceDayService, type DayLesson, type Recipient } from './attendance-day.service';
import { dueReminders, type DueReminder } from './attendance-reminders';
import { renderAttendanceTable } from './attendance-report.image';

/** A message under Telegram's 4096 characters, cut between lines. */
const TELEGRAM_LIMIT = 4000;

type Organization = { id: string; type: OrgType; name: string };

/** One piece of news for one person: their bell, and the attendance bot when linked. */
interface Outgoing {
  recipient: Recipient;
  /** Notification type, for the bell. */
  type: string;
  title: string;
  text: string;
  link: string | null;
  /** Whether the Telegram message gets an "Open EduWay" button. */
  open: boolean;
}

const t = (language: Language, key: MessageKey, params?: MessageParams) => translate(language, key, params);

function split(text: string): string[] {
  const parts: string[] = [];
  let current = '';
  for (const line of text.split('\n')) {
    if (current && current.length + line.length + 1 > TELEGRAM_LIMIT) {
      parts.push(current);
      current = line;
    } else current = current ? `${current}\n${line}` : line;
  }
  parts.push(current);
  return parts;
}

/**
 * The attendance day at course centres (the owner's decisions of 2026-12-12),
 * checked every minute (`ATTENDANCE_TICK_MS`):
 *
 * - reminders to teachers who have not taken a lesson's attendance
 *   (`dueReminders`): in their EduWay bell always, and from the attendance bot
 *   when they linked Telegram;
 * - at 21:00 the day's close (`AttendanceDayService.close`): every lesson is
 *   recorded as taken on time or skipped; then each group whose lessons were
 *   all taken, and which has a parents' chat, gets its table as a picture
 *   there; then the director gets the skipped lessons, in the bot if linked
 *   and in the bell.
 *
 * Everything is stamped in `attendance_notices` once it went out, so a restart
 * sends nothing twice and a server that was down sends when it is back (that
 * evening: a day is closed only on its own date). Like the debtors sweep, a
 * message is done once Telegram answered, even with a refusal; only one that
 * got no answer is tried again on the next tick. Organizations are picked on
 * the admin connection, course centres only, and each is worked through
 * `TenantJobRunner` as itself; Telegram is called between transactions.
 */
@Injectable()
export class AttendanceSweep implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(AttendanceSweep.name);
  private running = false;
  private timers: NodeJS.Timeout[] = [];

  constructor(
    @Inject(ENV) private readonly env: Env,
    @InjectDataSource('admin') private readonly admin: DataSource,
    private readonly clock: ClockService,
    private readonly jobs: TenantJobRunner,
    private readonly day: AttendanceDayService,
    private readonly telegram: TelegramService,
    private readonly chats: CourseChatsService,
    private readonly bots: TelegramBotsService,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit(): void {
    // A first look soon after start, so a restart at 21:05 closes the day at once.
    const first = setTimeout(() => void this.run(), 10_000);
    const every = setInterval(() => void this.run(), this.env.ATTENDANCE_TICK_MS);
    first.unref();
    every.unref();
    this.timers = [first, every];
  }

  onModuleDestroy(): void {
    for (const timer of this.timers) clearTimeout(timer);
  }

  async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const now = this.clock.now();
      const today = this.clock.today(now);
      const time = this.clock.time(now);
      const bot = (await this.telegram.config()).on.attendance ?? null;
      // Course centres only (the owner's scope of #15): a school is never visited.
      const organizations: Organization[] = await this.admin.query(
        `SELECT o."id", o."type", o."name" FROM "organizations" o
          WHERE o."type" = 'course_center' AND o."status" = 'active'
          ORDER BY o."created_at"`,
      );
      for (const organization of organizations) {
        try {
          await this.runFor(organization, today, time, bot);
        } catch (error) {
          // One centre's failure must not hold the others back.
          this.log.warn(`Attendance for ${organization.id} failed: ${String(error)}`);
        }
      }
    } catch (error) {
      this.log.warn(`Attendance sweep failed: ${String(error)}`);
    } finally {
      this.running = false;
    }
  }

  private async runFor(organization: Organization, today: DateOnly, time: string, bot: BotRecord | null): Promise<void> {
    await this.remind(organization, today, time, bot);
    if (time < ATTENDANCE_CLOSES_AT) return;
    await this.jobs.run(organization, () => this.day.close(today));
    await this.sendParents(organization, today, bot);
    await this.sendDirector(organization, today, bot);
  }

  // ── Reminders ─────────────────────────────────────────────────────────

  private async remind(organization: Organization, today: DateOnly, time: string, bot: BotRecord | null): Promise<void> {
    const plan = await this.jobs.run(organization, async () => {
      const lessons = await this.day.lessonsOn(today);
      if (lessons.length === 0) return [];
      const due = dueReminders(lessons, time, await this.day.doneOn(today), today);
      if (due.length === 0) return [];
      const recipients = await this.day.teacherRecipients(due.map((d) => d.teacherId), bot?.telegramId ?? null);
      return due.flatMap((d) => {
        const recipient = recipients.get(d.teacherId);
        return recipient ? [{ due: d, recipient }] : [];
      });
    });
    for (const { due, recipient } of plan) {
      const sent = await this.deliver(bot, this.reminderOf(due, recipient));
      if (!sent) continue;
      await this.jobs.run(organization, async () => {
        for (const key of due.keys) await this.day.stamp(due.kind, today, key);
      });
    }
  }

  private reminderOf(due: DueReminder, recipient: Recipient): Outgoing {
    const language = recipient.language;
    const lessons = due.lessons
      .map((l: DayLesson) => t(language, 'attendance.lessonLine', { group: l.courseName, time: `${l.startTime}–${l.endTime}` }))
      .join('\n');
    if (due.kind === 'evening') {
      const rest = lessons ? t(language, 'attendance.eveningOpen', { lessons }) : t(language, 'attendance.eveningDone');
      return {
        recipient,
        type: 'attendance.evening',
        title: t(language, 'attendance.eveningTitle', { time: due.closesAt }),
        text: `${t(language, 'attendance.evening', { time: due.closesAt })}\n\n${rest}`,
        link: '/my-lessons',
        open: true,
      };
    }
    const key = due.kind === 'day' ? 'attendance.remindDay' : 'attendance.remindLesson';
    return {
      recipient,
      type: 'attendance.reminder',
      title: t(language, 'attendance.remindTitle'),
      text: t(language, key, { lessons, time: due.closesAt }),
      link: '/my-lessons',
      open: true,
    };
  }

  // ── 21:00: the parents' tables ────────────────────────────────────────

  private async sendParents(organization: Organization, today: DateOnly, bot: BotRecord | null): Promise<void> {
    if (!bot) return;
    const tables = await this.jobs.run(organization, async () => {
      const closed = await this.day.closedOn(today);
      if (closed.length === 0) return [];
      return this.day.parentsTables(today, closed, await this.day.doneOn(today));
    });
    for (const table of tables) {
      const images = await renderAttendanceTable({
        language: table.language,
        centre: organization.name,
        group: table.courseName,
        date: today,
        lessons: table.lessons,
        students: table.students,
      });
      const caption = t(table.language, 'attendanceImage.caption', { group: table.courseName, date: dottedDate(today) });
      const r = await this.chats.post(
        organization,
        { id: table.courseId, chat: 'parentsChatId' },
        { token: bot.token, chatId: table.chatId },
        images.map((image, i) => (to) =>
          this.telegram.sendPhoto(to.token, to.chatId, image, {
            caption: i === 0 ? caption : undefined,
            filename: `attendance-${today}${images.length > 1 ? `-${i + 1}` : ''}.png`,
          }),
        ),
      );
      if (!r.answered) continue;
      if (!r.ok) this.log.warn(`Parents' table for ${table.courseId} refused: ${r.description ?? '—'}`);
      await this.jobs.run(organization, () => this.day.stamp('parents', today, `parents:${table.courseId}:${today}`));
    }
  }

  // ── 21:00: the director's skipped list ────────────────────────────────

  private async sendDirector(organization: Organization, today: DateOnly, bot: BotRecord | null): Promise<void> {
    const plan = await this.jobs.run(organization, async () => {
      if ((await this.day.doneOn(today)).has(`director:${today}`)) return null;
      const skipped = (await this.day.closedOn(today)).filter((l) => !l.onTime);
      return { skipped, director: await this.day.director(bot?.telegramId ?? null) };
    });
    if (!plan) return;
    if (plan.skipped.length > 0 && plan.director) {
      const language = plan.director.language;
      const lines = plan.skipped
        .map((l) =>
          t(language, 'attendance.skippedLine', {
            time: `${l.startTime}–${l.endTime}`,
            group: l.courseName,
            teacher: l.teacherName ?? t(language, 'attendance.noTeacher'),
          }),
        )
        .join('\n');
      const date = dottedDate(today);
      const sent = await this.deliver(bot, {
        recipient: plan.director,
        type: 'attendance.skipped',
        title: t(language, 'attendance.skippedTitle', { date }),
        text: t(language, 'attendance.skipped', { centre: organization.name, date, time: ATTENDANCE_CLOSES_AT, lines }),
        link: null,
        open: false,
      });
      if (!sent) return;
    }
    await this.jobs.run(organization, () => this.day.stamp('director', today, `director:${today}`));
  }

  // ── Delivery ──────────────────────────────────────────────────────────

  /**
   * Telegram first (when linked and the bot is set), then the bell. False only
   * when Telegram gave no answer at all: nothing is recorded and the next tick
   * tries again, so the bell is not rung twice either.
   */
  private async deliver(bot: BotRecord | null, out: Outgoing): Promise<boolean> {
    if (bot && out.recipient.chatId) {
      const keyboard = out.open ? await this.bots.openEduWay(out.recipient.language) : undefined;
      const parts = split(out.text);
      for (let i = 0; i < parts.length; i++) {
        const r = await this.telegram.send(bot.token, out.recipient.chatId, parts[i], {
          keyboard: i === parts.length - 1 ? keyboard : undefined,
        });
        if (!r.answered) return false;
        if (!r.ok) {
          this.log.warn(`Attendance message refused by Telegram: ${r.description ?? '—'}`);
          break;
        }
      }
    }
    if (out.recipient.userId) {
      await this.notifications.create({
        actorType: 'user',
        actorId: out.recipient.userId,
        type: out.type,
        title: out.title.slice(0, 300),
        body: out.text,
        link: out.link,
      });
    }
    return true;
  }
}
