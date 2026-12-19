import { readFileSync, statSync } from 'node:fs';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { currentDate, currentMonthKey, currentTime } from '@edu/core';
import type { DateOnly, MonthKey } from '@edu/contracts';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';

/**
 * The single source of "now" for anything that bills.
 *
 * The finance engine never calls `new Date()`; it takes `currentMonthKey` as a
 * parameter, and this is what supplies it. The server runs in UTC while the
 * business runs in Tashkent (UTC+5), so for the first five hours of every
 * month the two disagree about which month it is — and that disagreement moves
 * every unpaid month by one. Deriving it from a configured zone in exactly one
 * place is what stops that.
 *
 * Local checks can set the clock (`DEV_CLOCK_FILE`, refused in production): a
 * file with one ISO instant, taken as "now" while it exists and read again
 * whenever it changes. The attendance reminders and the 21:00 close are timed
 * by it, so a check moves through a day without waiting for it.
 */
@Injectable()
export class ClockService {
  private readonly log = new Logger(ClockService.name);
  private fixed: { mtimeMs: number; at: Date | null } | null = null;

  constructor(@Inject(ENV) private readonly env: Env) {}

  get timeZone(): string {
    return this.env.APP_TIMEZONE;
  }

  /** The instant it is now: the real one, unless a local check has set the clock. */
  now(): Date {
    const file = this.env.DEV_CLOCK_FILE;
    if (!file) return new Date();
    try {
      const { mtimeMs } = statSync(file);
      if (this.fixed?.mtimeMs !== mtimeMs) {
        const at = new Date(readFileSync(file, 'utf8').trim());
        this.fixed = { mtimeMs, at: Number.isNaN(at.getTime()) ? null : at };
        this.log.log(`Clock set to ${this.fixed.at?.toISOString() ?? 'the real time (unreadable file)'}`);
      }
      return this.fixed.at ?? new Date();
    } catch {
      return new Date();
    }
  }

  /** `YYYY-MM` for the current month in the configured zone. */
  currentMonthKey(now: Date = this.now()): MonthKey {
    return currentMonthKey(this.env.APP_TIMEZONE, now);
  }

  /** `YYYY-MM-DD` for today in the configured zone. */
  today(now: Date = this.now()): DateOnly {
    return currentDate(this.env.APP_TIMEZONE, now);
  }

  /** `HH:MM` now in the configured zone. */
  time(now: Date = this.now()): string {
    return currentTime(this.env.APP_TIMEZONE, now);
  }
}
