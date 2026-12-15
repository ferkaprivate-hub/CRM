import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { DateOnly, OrgType } from '@edu/contracts';
import { ClockService } from '../../common/services/clock.service';
import { TenantJobRunner } from '../../common/tenant/tenant-job.runner';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';
import { NotificationsService } from '../notifications/notifications.service';
import { PaymentStopsService } from './payment-stops.service';

/** `due`: not gone through today yet. Otherwise it is here because somebody in it is stopped. */
type Centre = { id: string; type: OrgType; due: boolean };

/**
 * Stops, every night, the students whose fee is late at course centres
 * (`PaymentStopsService.night`), and lets back within minutes whoever owes
 * nothing any more without any request having said so.
 *
 * It looks every five minutes (`PAYMENT_STOPS_TICK_MS`) rather than firing at
 * midnight: `settings.payment_stops_checked_on` says whether a centre was gone
 * through today, so the first look after midnight does it, a server that was
 * down does it when it is back, and nothing is done twice. Centres are picked
 * on the admin connection, and one whose day is done and where nobody is
 * stopped is not visited at all. Each visit is one transaction as that centre
 * (`TenantJobRunner`), holding its stops, its tasks, the bell and the stamp
 * together; the bell is pushed to open pages after COMMIT.
 *
 * A suspended centre is not visited: nobody new is stopped in it, and what was
 * open waits until it is active again.
 */
@Injectable()
export class PaymentStopsSweep implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(PaymentStopsSweep.name);
  private running = false;
  private timers: NodeJS.Timeout[] = [];

  constructor(
    @Inject(ENV) private readonly env: Env,
    @InjectDataSource('admin') private readonly admin: DataSource,
    private readonly clock: ClockService,
    private readonly jobs: TenantJobRunner,
    private readonly stops: PaymentStopsService,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit(): void {
    const first = setTimeout(() => void this.run(), 15_000);
    const every = setInterval(() => void this.run(), this.env.PAYMENT_STOPS_TICK_MS);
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
      const today = this.clock.today();
      const centres: Centre[] = await this.admin.query(
        `SELECT c.* FROM (
           SELECT o."id", o."type", o."created_at",
                  (COALESCE(s."payment_stops_enabled", true)
                    AND COALESCE(s."payment_stops_checked_on" < $1, true)) AS "due",
                  EXISTS (SELECT 1 FROM "payment_stops" p
                           WHERE p."organization_id" = o."id" AND p."ended_on" IS NULL) AS "open"
             FROM "organizations" o LEFT JOIN "settings" s ON s."organization_id" = o."id"
            WHERE o."type" = 'course_center' AND o."status" = 'active') c
          WHERE c."due" OR c."open"
          ORDER BY c."created_at"`,
        [today],
      );
      for (const centre of centres) {
        try {
          await this.visit(centre, today);
        } catch (error) {
          // One centre's failure must not hold the others back; the next look tries again.
          this.log.warn(`Payment stops for ${centre.id} failed: ${String(error)}`);
        }
      }
    } catch (error) {
      this.log.warn(`Payment stops sweep failed: ${String(error)}`);
    } finally {
      this.running = false;
    }
  }

  private async visit(centre: Centre, today: DateOnly): Promise<void> {
    if (centre.due) {
      const written = await this.jobs.run(centre, () => this.stops.night(today));
      for (const notification of written) this.notifications.push(notification);
    } else {
      await this.jobs.run(centre, () => this.stops.refresh());
    }
  }
}
