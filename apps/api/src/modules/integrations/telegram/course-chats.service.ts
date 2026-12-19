import { Injectable, Logger } from '@nestjs/common';
import type { OrgType } from '@edu/contracts';
import { TenantJobRunner } from '../../../common/tenant/tenant-job.runner';
import { TenantRepositoryFactory, type TenantRepository } from '../../../common/tenant/tenant.repository';
import { Course } from '../../../database/entities';
import { type PostTarget, TelegramService, type TelegramResult } from './telegram.service';

/**
 * Posts to a centre group's Telegram chats: its own, where the debtors list
 * goes, and its parents', where the attendance table does. When such a chat
 * becomes a supergroup, its groups follow it to the new id.
 */
@Injectable()
export class CourseChatsService {
  private readonly logger = new Logger(CourseChatsService.name);
  private readonly courses: TenantRepository<Course>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly jobs: TenantJobRunner,
    private readonly telegram: TelegramService,
  ) {
    this.courses = repos.forEntity(Course);
  }

  /**
   * Send one thing to a group's chat, in as many messages as it takes, up to
   * the first that fails, whose answer comes back. If the chat moves partway,
   * only the refused message is sent again, and the rest go after it.
   */
  async post(
    organization: { id: string; type: OrgType },
    course: { id: string; chat: 'telegramChatId' | 'parentsChatId' },
    to: PostTarget,
    parts: ((to: PostTarget) => Promise<TelegramResult>)[],
  ): Promise<TelegramResult> {
    let target = to;
    for (const part of parts) {
      const posted = await this.telegram.post(target, part, async (newId) => {
        await this.follow(organization, target.chatId, newId);
        const now = await this.jobs.run(organization, () => this.courses.findOneById(course.id));
        const chatId = now?.[course.chat];
        return chatId ? { ...target, chatId } : null;
      });
      if (!posted.answer.ok) return posted.answer;
      target = posted.to;
    }
    return { ok: true, answered: true };
  }

  /**
   * Every group of this centre that posts to the chat goes on with its new id,
   * in both columns. Not through `CoursesService.update`, which takes a changed
   * chat for a new one and would send today's list or table again. Another
   * centre's group with the same chat follows when its own post is refused.
   */
  private async follow(organization: { id: string; type: OrgType }, from: string, to: string): Promise<void> {
    const moved = await this.jobs.run(organization, async () => {
      // Locked, so a chat the director is saving at this moment is seen and kept.
      const courses = await this.courses.find({
        where: [{ telegramChatId: from }, { parentsChatId: from }],
        order: { id: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      for (const course of courses) {
        await this.courses.update(course.id, {
          ...(course.telegramChatId === from ? { telegramChatId: to } : {}),
          ...(course.parentsChatId === from ? { parentsChatId: to } : {}),
        });
      }
      return courses.length;
    });
    if (moved) this.logger.log(`Chat ${from} of ${moved} group(s) at ${organization.id} became a supergroup: its id is now ${to}`);
  }
}
