import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager, IsNull } from 'typeorm';
import type { ActorType, Paginated } from '@edu/contracts';
import { paginate } from '../../common/dto/pagination.dto';
import { Notification } from '../../database/entities';
import { AppGateway } from '../realtime/app.gateway';

export interface NewNotification {
  actorType: ActorType;
  actorId: string;
  type: string;
  title: string;
  body?: string | null;
  link?: string | null;
}

@Injectable()
export class NotificationsService {
  constructor(
    // Notifications are addressed to a principal, not an organization, and a
    // platform admin has no org — so this is not a tenant-scoped table.
    @InjectDataSource('admin') private readonly ds: DataSource,
    private readonly gateway: AppGateway,
  ) {}

  private get repo() {
    return this.ds.getRepository(Notification);
  }

  /** Persist first, then push. A dropped socket must not lose the record. */
  async create(params: NewNotification): Promise<Notification> {
    const saved = await this.write(params, this.ds.manager);
    this.push(saved);
    return saved;
  }

  /**
   * Only persist, with the caller's own transaction: work that must not tell
   * anybody about something it then rolls back. Call `push` once it committed.
   */
  write(params: NewNotification, manager: EntityManager): Promise<Notification> {
    const repo = manager.getRepository(Notification);
    return repo.save(
      repo.create({
        actorType: params.actorType,
        actorId: params.actorId,
        type: params.type,
        title: params.title,
        body: params.body ?? null,
        link: params.link ?? null,
      }),
    );
  }

  /** Show a saved notification on the person's open pages. */
  push(saved: Notification): void {
    this.gateway.emitToUser(saved.actorType, saved.actorId, 'notification:new', saved);
  }

  async list(
    actorType: ActorType,
    actorId: string,
    page = 1,
    pageSize = 25,
  ): Promise<Paginated<Notification> & { unread: number }> {
    const [items, total] = await this.repo.findAndCount({
      where: { actorType, actorId },
      order: { createdAt: 'DESC' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    });
    const unread = await this.repo.count({ where: { actorType, actorId, readAt: IsNull() } });
    return { ...paginate(items, total, page, pageSize), unread };
  }

  async markRead(actorType: ActorType, actorId: string, id: string): Promise<void> {
    await this.repo.update({ id, actorType, actorId }, { readAt: new Date() });
  }

  async markAllRead(actorType: ActorType, actorId: string): Promise<number> {
    const result = await this.repo.update(
      { actorType, actorId, readAt: IsNull() },
      { readAt: new Date() },
    );
    return result.affected ?? 0;
  }
}
