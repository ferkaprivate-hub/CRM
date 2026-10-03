import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { ActorType, AdminRole } from '@edu/contracts';
import { ChatMessage, ChatThread, Organization } from '../../database/entities';
import { NotificationsService } from '../notifications/notifications.service';
import { AppGateway } from '../realtime/app.gateway';
import { TelegramService } from '../integrations/telegram/telegram.service';
import { msg } from '../../common/i18n';

interface Caller {
  actorType: ActorType | null;
  actorId: string | null;
  organizationId: string | null;
  /** Platform admins only. A CRM member is an admin who may not triage support. */
  adminRole?: AdminRole | null;
}

function orgTypeLabel(type: string | null): string {
  if (type === 'course_center') return 'Course Center';
  if (type === 'private_school') return 'Private School';
  return type || 'N/A';
}

@Injectable()
export class ChatService {
  constructor(
    // Threads can be opened by a signed-out visitor, so this table is not
    // tenant-scoped and cannot use the tenant repository.
    @InjectDataSource('admin') private readonly ds: DataSource,
    private readonly telegram: TelegramService,
    private readonly gateway: AppGateway,
    private readonly notifications: NotificationsService,
  ) {}

  private get threads() {
    return this.ds.getRepository(ChatThread);
  }
  private get messages() {
    return this.ds.getRepository(ChatMessage);
  }

  /**
   * The caller's open conversation, or null.
   *
   * Separate from `openThread` because it must never create one: the widget
   * asks this on every page load just to restore history, and creating there
   * would litter the table with an empty thread for everybody who has the app
   * open and never says a word.
   */
  async findOpenThread(caller: Caller, visitorId?: string): Promise<ChatThread | null> {
    if (caller.actorId) {
      return this.threads.findOne({
        where: { actorType: caller.actorType!, actorId: caller.actorId, status: 'open' },
        order: { lastMessageAt: 'DESC' },
      });
    }
    if (visitorId) {
      return this.threads.findOne({
        where: { visitorId, status: 'open' },
        order: { lastMessageAt: 'DESC' },
      });
    }
    return null;
  }

  /** Reuse the caller's open thread rather than opening a new one each visit. */
  async openThread(
    caller: Caller,
    info: { visitorId?: string; visitorName?: string; visitorPhone?: string; userRole?: string },
  ): Promise<ChatThread> {
    const existing = caller.actorId
      ? await this.threads.findOne({
          where: { actorType: caller.actorType!, actorId: caller.actorId, status: 'open' },
          order: { lastMessageAt: 'DESC' },
        })
      : info.visitorId
        ? await this.threads.findOne({
            where: { visitorId: info.visitorId, status: 'open' },
            order: { lastMessageAt: 'DESC' },
          })
        : null;
    if (existing) return existing;

    const org = caller.organizationId
      ? await this.ds.getRepository(Organization).findOne({ where: { id: caller.organizationId } })
      : null;

    return this.threads.save(
      this.threads.create({
        actorType: caller.actorType,
        actorId: caller.actorId,
        visitorId: info.visitorId ?? null,
        visitorName: info.visitorName ?? null,
        visitorPhone: info.visitorPhone ?? null,
        organizationId: caller.organizationId,
        orgName: org?.name ?? null,
        orgType: org?.type ?? null,
        userRole: info.userRole ?? null,
        status: 'open',
        lastMessageAt: new Date(),
      }),
    );
  }

  /**
   * Ownership check.
   *
   * Every branch requires a non-null identity on BOTH sides. The obvious
   * formulation — `thread.actorId === caller.actorId` — is satisfied by
   * `null === null`, which made every anonymous conversation readable by
   * every other visitor. Two unknowns are not a match.
   */
  async assertAccess(threadId: string, caller: Caller, visitorId?: string): Promise<ChatThread> {
    const thread = await this.threads.findOne({ where: { id: threadId } });
    if (!thread) throw new NotFoundException(msg('notFound.conversation'));

    // The platform owner triages every conversation.
    if (caller.actorType === 'admin' && caller.adminRole === 'owner') return thread;

    // Signed-in owner.
    if (
      thread.actorId !== null &&
      caller.actorId !== null &&
      thread.actorType === caller.actorType &&
      thread.actorId === caller.actorId
    ) {
      return thread;
    }

    // Anonymous visitor: only with the browser id the thread was opened under.
    if (
      thread.actorId === null &&
      thread.visitorId !== null &&
      visitorId !== undefined &&
      visitorId !== '' &&
      thread.visitorId === visitorId
    ) {
      return thread;
    }

    throw new ForbiddenException(msg('chat.notYours'));
  }

  async messagesFor(
    threadId: string,
    caller: Caller,
    visitorId?: string,
  ): Promise<ChatMessage[]> {
    await this.assertAccess(threadId, caller, visitorId);
    return this.messages.find({ where: { threadId }, order: { createdAt: 'ASC' } });
  }

  /**
   * A visitor message: saved, pushed to any open sockets, then forwarded to
   * Telegram. The forward is last and failure-tolerant, so an outage there
   * cannot lose the message or fail the request.
   */
  async sendVisitorMessage(
    threadId: string,
    text: string,
    caller: Caller,
    visitorId?: string,
  ): Promise<ChatMessage> {
    const thread = await this.assertAccess(threadId, caller, visitorId);

    const message = await this.messages.save(
      this.messages.create({ threadId, sender: 'visitor', text }),
    );
    await this.threads.update(threadId, { lastMessageAt: new Date() });
    this.gateway.emitToThread(threadId, 'chat:message', message);

    const header =
      `*Organization:* ${thread.orgName ?? 'N/A'}\n` +
      `*Type:* ${orgTypeLabel(thread.orgType)}\n` +
      `*Name:* ${thread.visitorName ?? 'Unknown'}\n` +
      `*Role:* ${thread.userRole ?? '--'}` +
      (thread.visitorPhone ? `\n*Phone:* ${thread.visitorPhone}` : '') +
      `\n*Message:*\n${text}`;

    const replyTo = await this.telegram.lastTelegramMessageId(threadId);
    const { messageId } = await this.telegram.sendToGroup(header, replyTo);
    if (messageId) {
      await this.messages.update(message.id, { telegramMessageId: String(messageId) });
    }

    return message;
  }

  /** A staff reply arriving from the Telegram webhook. */
  async receiveStaffMessage(
    threadId: string,
    text: string,
    telegramMessageId: number | null,
  ): Promise<ChatMessage> {
    const message = await this.messages.save(
      this.messages.create({
        threadId,
        sender: 'staff',
        text,
        telegramMessageId: telegramMessageId ? String(telegramMessageId) : null,
      }),
    );
    await this.threads.update(threadId, { lastMessageAt: new Date() });
    this.gateway.emitToThread(threadId, 'chat:message', message);

    const thread = await this.threads.findOne({ where: { id: threadId } });
    if (thread?.actorType && thread.actorId) {
      const preview = text.length > 80 ? `${text.slice(0, 80)}…` : text;
      await this.notifications.create({
        actorType: thread.actorType,
        actorId: thread.actorId,
        type: 'chat_reply',
        title: `Reply from ${thread.orgName ?? thread.visitorName ?? 'support'}`,
        body: preview,
        link: 'chat',
      });
    }

    return message;
  }
}
