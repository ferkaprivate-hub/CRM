import { ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, IsNull } from 'typeorm';
import type { ActorType } from '@edu/contracts';
import { Admin, ChatMessage, ChatThread, Organization, User } from '../../database/entities';
import { NotificationsService } from '../notifications/notifications.service';
import { AppGateway } from '../realtime/app.gateway';
import { TelegramService } from '../integrations/telegram/telegram.service';
import { msg } from '../../common/i18n';

interface Caller {
  actorType: ActorType | null;
  actorId: string | null;
  organizationId: string | null;
}

function orgTypeLabel(type: string | null): string {
  if (type === 'course_center') return 'Course Center';
  if (type === 'private_school') return 'Private School';
  return type || 'N/A';
}

const ROLE_LABEL: Record<string, string> = {
  admin: 'Administrator',
  member: 'Staff member',
  teacher: 'Teacher',
};

/** Telegram's HTML mode needs exactly these three escaped, and nothing else. */
function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Who wrote, as the support group should see it. */
interface Sender {
  orgName: string;
  orgType: string;
  name: string;
  role: string;
  phone: string | null;
}

/** Something written in the support group, as the webhook hands it over. */
interface StaffMessage {
  /** Its number in Telegram, and whose numbering that is (`ChatMessage.telegramSource`). */
  messageId: number;
  source: string;
  /** What was typed, a `/reply <threadId>` in front included. */
  text: string;
  /** The conversation it points at and what it says there; null when it points at none. */
  to: { threadId: string; text: string } | null;
  edited: boolean;
}

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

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
    // A signed-in caller's name and role come from their account. The browser
    // used to send them, which is how every message read "Organization user".
    const sender = caller.actorId ? await this.describeActor(caller.actorType, caller.actorId) : null;

    return this.threads.save(
      this.threads.create({
        actorType: caller.actorType,
        actorId: caller.actorId,
        visitorId: info.visitorId ?? null,
        visitorName: sender?.name ?? info.visitorName ?? null,
        visitorPhone: sender?.phone ?? info.visitorPhone ?? null,
        organizationId: caller.organizationId,
        orgName: org?.name ?? sender?.orgName ?? null,
        orgType: org?.type ?? null,
        userRole: sender?.role ?? info.userRole ?? null,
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

    // Nobody reads another person's conversation here — not even the platform
    // owner. Support answers from Telegram; the widget is only ever a person
    // and their own thread. Letting the owner through meant that signing in
    // as the owner on a browser somebody else had used showed their chat,
    // and whatever the owner typed was posted into it in their name.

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

    const s = await this.senderOf(thread);
    const line = (label: string, value: string) => `<b>${label}:</b> ${escapeHtml(value)}\n`;
    const header =
      line('Organization', s.orgName) +
      line('Type', s.orgType) +
      line('Name', s.name) +
      line('Role', s.role) +
      (s.phone ? line('Phone', s.phone) : '') +
      `<b>Message:</b>\n${escapeHtml(text)}`;

    const sent = await this.telegram.sendToGroup(threadId, header);
    if (sent) {
      await this.messages.update(message.id, { telegramMessageId: String(sent.messageId), telegramSource: sent.source });
    }

    return message;
  }

  /**
   * Who a thread belongs to, read fresh from the account on every message, so
   * a renamed organization or a promoted member shows as they are now — and
   * threads opened before roles were recorded properly still read correctly.
   * Anonymous visitors have no account, so their thread's own fields are all
   * there is.
   */
  private async senderOf(thread: ChatThread): Promise<Sender> {
    if (thread.actorType && thread.actorId) {
      const s = await this.describeActor(thread.actorType, thread.actorId);
      if (s) return s;
    }
    return {
      orgName: thread.orgName ?? 'N/A',
      orgType: orgTypeLabel(thread.orgType),
      name: thread.visitorName ?? 'Unknown',
      role: thread.userRole ?? 'Visitor',
      phone: thread.visitorPhone,
    };
  }

  private async describeActor(actorType: ActorType | null, actorId: string): Promise<Sender | null> {
    if (actorType === 'user') {
      const user = await this.ds
        .getRepository(User)
        .findOne({ where: { id: actorId }, relations: { organization: true } });
      if (!user) return null;
      const role = ROLE_LABEL[user.role] ?? user.role;
      return {
        orgName: user.organization?.name ?? 'N/A',
        orgType: orgTypeLabel(user.organization?.type ?? null),
        name: user.fullName,
        role: user.position ? `${role} (${user.position})` : role,
        phone: user.phone,
      };
    }
    if (actorType === 'admin') {
      const admin = await this.ds.getRepository(Admin).findOne({ where: { id: actorId } });
      if (!admin) return null;
      return {
        orgName: 'Eduway platform',
        orgType: 'Platform',
        name: admin.fullName,
        role: admin.role === 'owner' ? 'Platform owner' : 'CRM member',
        phone: admin.phone,
      };
    }
    return null;
  }

  /**
   * A staff reply arriving from the Telegram webhook, or an edit of one.
   *
   * Telegram may deliver either more than once, and an edit at the same moment
   * as its original, so a reply is announced only by the delivery that saved it.
   * An edit that was never saved is a reply like any other: a mistyped `/reply`
   * put right, or an edit that overtook its original.
   */
  async receiveStaffMessage(reply: StaffMessage): Promise<void> {
    if (reply.edited && (await this.editStaffMessage(reply))) return;
    if (!reply.to) return;

    const message = await this.saveStaffMessage(reply, reply.to);
    if (!message) {
      // The original was saved while this edit was looking for it.
      if (reply.edited) await this.editStaffMessage(reply);
      return;
    }

    const { threadId, text } = message;
    // Before anything is awaited, so an edit on its heels cannot be pushed first.
    this.gateway.emitToThread(threadId, 'chat:message', message);
    await this.threads.update(threadId, { lastMessageAt: new Date() });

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
  }

  /** Save a reply, or null when it is here already. */
  private async saveStaffMessage(
    { messageId, source }: StaffMessage,
    { threadId, text }: { threadId: string; text: string },
  ): Promise<ChatMessage | null> {
    const telegramMessageId = String(messageId);
    // The unique index cannot see a repeat of a row that does not say whose numbering it is in.
    const unsourced = { threadId, sender: 'staff' as const, telegramMessageId, telegramSource: IsNull() };
    if (await this.messages.existsBy(unsourced)) return null;

    const row = this.messages.create({ threadId, sender: 'staff', text, telegramMessageId, telegramSource: source });
    const { raw } = await this.messages.createQueryBuilder().insert().values(row).orIgnore().execute();
    if (!raw.length) return null;
    const { telegramSource: _, ...message } = row;
    return message;
  }

  /**
   * Put an edited reply's new text in the message already saved, and in the
   * visitor's open chat. False when that reply was never saved.
   *
   * A message stays in the conversation it was sent to. An edit that points at
   * another one changes nothing: its words are for a different school, and
   * neither may see the other's.
   */
  private async editStaffMessage({ messageId, source, text, to }: StaffMessage): Promise<boolean> {
    const number = { telegramMessageId: String(messageId), sender: 'staff' as const };
    const saved =
      (await this.messages.findOneBy({ ...number, telegramSource: source })) ??
      // Without a source the number alone proves nothing, so the edit has to point somewhere too.
      (to && (await this.messages.findOneBy({ ...number, telegramSource: IsNull() })));
    if (!saved) return false;

    // Still opening with `/reply`, it names no conversation that exists or says nothing to it.
    const corrected = to?.text ?? text;
    if ((to && to.threadId !== saved.threadId) || /^\/reply\b/.test(corrected)) {
      this.logger.warn(`Edit of staff message ${messageId} (${source}) ignored: it no longer answers conversation ${saved.threadId}`);
      return true;
    }

    const { affected } = await this.messages
      .createQueryBuilder()
      .update({ text: corrected })
      .where('id = :id AND text <> :corrected', { id: saved.id, corrected })
      .execute();
    if (affected) this.gateway.emitToThread(saved.threadId, 'chat:message', { ...saved, text: corrected });
    return true;
  }
}
