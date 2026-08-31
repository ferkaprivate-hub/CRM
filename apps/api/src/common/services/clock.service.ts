import { Inject, Injectable } from '@nestjs/common';
import { currentDate, currentMonthKey } from '@edu/core';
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
 */
@Injectable()
export class ClockService {
  constructor(@Inject(ENV) private readonly env: Env) {}

  get timeZone(): string {
    return this.env.APP_TIMEZONE;
  }

  /** `YYYY-MM` for the current month in the configured zone. */
  currentMonthKey(now: Date = new Date()): MonthKey {
    return currentMonthKey(this.env.APP_TIMEZONE, now);
  }

  /** `YYYY-MM-DD` for today in the configured zone. */
  today(now: Date = new Date()): DateOnly {
    return currentDate(this.env.APP_TIMEZONE, now);
  }
}
