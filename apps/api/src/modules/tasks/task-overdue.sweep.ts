import { Injectable, Logger } from '@nestjs/common';
import { Interval, Timeout } from '@nestjs/schedule';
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
 * On `@nestjs/schedule`, brought in with the second job (the morning debtor
 * lists, `DebtorsTelegramSweep`): once an hour, and a first pass a minute
 * after start.
 *
 * Idempotent through `overdue_notified_at`, so running hourly sends one
 * notification per task, not one per hour. The column is cleared when a task
 * is reopened or given a new deadline, which is what lets it warn again.
 */
@Injectable()
export class TaskOverdueSweep {
  private readonly log = new Logger(TaskOverdueSweep.name);
  private running = false;

  constructor(
    @InjectDataSource('admin') private readonly admin: DataSource,
    private readonly clock: ClockService,
    private readonly notifications: NotificationsService,
  ) {}

  @Timeout(FIRST_RUN_DELAY)
  first(): void {
    void this.run();
  }

  @Interval(HOUR)
  hourly(): void {
    void this.run();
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
