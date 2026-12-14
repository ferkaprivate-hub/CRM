import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, IsNull, LessThan, Not } from 'typeorm';
import { currentTime } from '@edu/core';
import type { DateOnly, DebtorWarningsDto, OrgType } from '@edu/contracts';
import { ClockService } from '../../common/services/clock.service';
import { TenantJobRunner } from '../../common/tenant/tenant-job.runner';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import { Course } from '../../database/entities';
import { CourseChatsService } from '../integrations/telegram/course-chats.service';
import { TelegramService } from '../integrations/telegram/telegram.service';
import { debtorsMessage } from './debtors-telegram.message';
import { DebtorsService } from './debtors.service';

const EVERY = 5 * 60 * 1000;

export interface DebtorsSweepResult {
  organizations: number;
  sent: number;
  failed: number;
}

/**
 * Every day at its centre's time (10:00 until the director picks another), each course centre group with a Telegram
 * chat gets its debtor list there, from the debtors bot (the owner's
 * decision). The list is `GET /debtors/warnings`: who owes for a month past
 * its due date. A group where nobody does gets nothing.
 *
 * It checks every five minutes rather than firing once at 10:00, and
 * `courses.telegram_debtors_sent_on` says which groups are done for the day:
 * a server that is down at 10:00 sends when it is back, and one restarted at
 * 10:01 does not send twice. A group is done once Telegram has answered,
 * even with a refusal ("bot is not a member") — that answer will be the same
 * in five minutes; only a request that got no answer is tried again.
 *
 * Course centres only: a school's group has no Telegram chat (the owner's
 * decision). Each organization's work runs as that organization
 * (`TenantJobRunner`), so its debtors are worked out under RLS exactly as on
 * the Debtors page; the messages go out between two short transactions.
 */
@Injectable()
export class DebtorsTelegramSweep {
  private readonly log = new Logger(DebtorsTelegramSweep.name);
  private readonly courses: TenantRepository<Course>;
  private running = false;

  constructor(
    repos: TenantRepositoryFactory,
    @InjectDataSource('admin') private readonly admin: DataSource,
    private readonly clock: ClockService,
    private readonly telegram: TelegramService,
    private readonly chats: CourseChatsService,
    private readonly jobs: TenantJobRunner,
    private readonly debtors: DebtorsService,
  ) {
    this.courses = repos.forEntity(Course);
  }

  @Interval(EVERY)
  tick(): void {
    void this.run();
  }

  /**
   * `anyTime` skips the clock, for a deliberate run. Safe to call whenever.
   *
   * Each centre has its own time and an off switch (`settings.debtors_time`,
   * `debtors_auto`), set by its director (the owner's decisions of
   * 2026-11-27); a centre is due once its time has come today.
   */
  async run(options: { anyTime?: boolean } = {}): Promise<DebtorsSweepResult> {
    const result: DebtorsSweepResult = { organizations: 0, sent: 0, failed: 0 };
    if (this.running) return result;
    this.running = true;
    try {
      const token = (await this.telegram.config()).on.debtors?.token;
      if (!token) return result;
      const today = this.clock.today();
      const now = options.anyTime ? '23:59' : currentTime(this.clock.timeZone);
      // On the admin connection: deciding whom to visit is a question about
      // every organization, which no tenant-scoped query may ask.
      const organizations: { id: string; type: OrgType }[] = await this.admin.query(
        `SELECT o."id", o."type" FROM "organizations" o
           JOIN "settings" s ON s."organization_id" = o."id"
          WHERE o."type" = 'course_center' AND o."status" = 'active'
            AND s."debtors_auto" = true AND s."debtors_time" <= $2
            AND EXISTS (
              SELECT 1 FROM "courses" c
               WHERE c."organization_id" = o."id" AND c."telegram_chat_id" IS NOT NULL
                 AND (c."telegram_debtors_sent_on" IS NULL OR c."telegram_debtors_sent_on" < $1))`,
        [today, now],
      );
      for (const organization of organizations) {
        result.organizations++;
        try {
          await this.runFor(organization, token, today, result);
        } catch (error) {
          // One organization's failure must not keep the others' lists back.
          this.log.warn(`Debtor lists for ${organization.id} failed: ${String(error)}`);
        }
      }
      if (result.sent || result.failed) this.log.log(`Debtor lists: ${result.sent} sent, ${result.failed} refused`);
      return result;
    } catch (error) {
      this.log.warn(`Debtor list sweep failed: ${String(error)}`);
      return result;
    } finally {
      this.running = false;
    }
  }

  private async runFor(
    organization: { id: string; type: OrgType },
    token: string,
    today: DateOnly,
    result: DebtorsSweepResult,
  ): Promise<void> {
    type Planned = { courseId: string; chatId: string; group: DebtorWarningsDto['groups'][number] | null };
    const plan = await this.jobs.run(organization, async (): Promise<Planned[]> => {
      const due = await this.courses.find({
        where: [
          { telegramChatId: Not(IsNull()), telegramDebtorsSentOn: IsNull() },
          { telegramChatId: Not(IsNull()), telegramDebtorsSentOn: LessThan(today) },
        ],
      });
      if (due.length === 0) return [];
      const { groups } = await this.debtors.warnings();
      const byCourse = new Map(groups.map((g) => [g.courseId, g]));
      return due.map((c) => ({ courseId: c.id, chatId: c.telegramChatId as string, group: byCourse.get(c.id) ?? null }));
    });

    const done: string[] = [];
    for (const item of plan) {
      if (!item.group || item.group.students.length === 0) {
        done.push(item.courseId);
        continue;
      }
      const r = await this.chats.post(
        organization,
        { id: item.courseId, chat: 'telegramChatId' },
        { token, chatId: item.chatId },
        debtorsMessage(item.group, today).map((part) => (to) => this.telegram.send(to.token, to.chatId, part)),
      );
      if (r.ok) result.sent++;
      else {
        result.failed++;
        this.log.warn(`Debtor list for group ${item.courseId} not sent: ${r.description ?? 'no answer'}`);
      }
      if (r.answered) done.push(item.courseId);
    }

    if (done.length === 0) return;
    await this.jobs.run(organization, async () => {
      for (const id of done) await this.courses.update(id, { telegramDebtorsSentOn: today });
    });
  }
}
