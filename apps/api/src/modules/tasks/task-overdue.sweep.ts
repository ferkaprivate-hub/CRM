import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In, IsNull, LessThan } from 'typeorm';
import { OPEN_TASK_STATUSES } from '@edu/contracts';
import { ClockService } from '../../common/services/clock.service';
import { msg } from '../../common/i18n';
import { Task } from '../../database/entities';
import { NotificationsService } from '../notifications/notifications.service';

const HOUR = 60 * 60 * 1000;
/** Long enough that a restart loop cannot spam, short enough to matter. */
const FIRST_RUN_DELAY = 60 * 1000;

/**
 * Tells people when their work has gone past its deadline.
 *
 * On the **admin** connection, deliberately: this runs on a timer with no
 * request behind it, so there is no `app.org_id`, and RLS would hand a
 * tenant-scoped query exactly nothing. It is the same reason login and the
 * chat webhook use `crm_admin`. One pass covers every organization, which is
 * fine because `APP_TIMEZONE` is global.
 *
 * A plain interval rather than `@nestjs/schedule`: this is the only scheduled
 * job in the system, and a dependency plus a module registration to express
 * "once an hour" is not worth it yet. When a second job appears — the refresh
 * token purge is the obvious one — that is the moment to bring the scheduler
 * in and move this onto it.
 *
 * Idempotent through `overdue_notified_at`, so running hourly sends one
 * notification per task, not one per hour. The column is cleared when a task
 * is reopened or given a new deadline, which is what lets it warn again.
 */
@Injectable()
export class TaskOverdueSweep implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(TaskOverdueSweep.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    @InjectDataSource('admin') private readonly admin: DataSource,
    private readonly clock: ClockService,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.run(), HOUR);
    // `unref` so a shutting-down process is not held open by a pending tick.
    this.timer.unref?.();
    setTimeout(() => void this.run(), FIRST_RUN_DELAY).unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Public so it can be triggered deliberately; safe to call at any time. */
  async run(): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      const today = this.clock.today();
      const repo = this.admin.getRepository(Task);

      const late = await repo.find({
        where: {
          dueDate: LessThan(today) as unknown as string,
          status: In([...OPEN_TASK_STATUSES]),
          overdueNotifiedAt: IsNull(),
        },
        relations: { assignee: true },
        take: 500,
      });
      if (late.length === 0) return 0;

      for (const task of late) {
        await this.notifications.create({
          actorType: 'user',
          actorId: task.assigneeId,
          type: 'task.overdue',
          title: msg('task.overdueTitle').message,
          body: task.description.slice(0, 280),
          link: 'tasks',
        });
        // Stamped one at a time: a crash half-way through should not re-send
        // to everybody it already reached.
        await repo.update(task.id, { overdueNotifiedAt: new Date() });
      }

      this.log.log(`Flagged ${late.length} overdue task(s)`);
      return late.length;
    } catch (err) {
      // A failed sweep must never take the process down; the next tick retries.
      this.log.warn(`Overdue sweep failed: ${String(err)}`);
      return 0;
    } finally {
      this.running = false;
    }
  }
}
