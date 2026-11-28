import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { normalizePhone } from '@edu/core';
import { msg } from '../../common/i18n';

const WINDOW_MS = 15 * 60_000;
const MAX_FAILURES = 10;
const PAUSE_MS = 15 * 60_000;
const MAX_KEYS = 50_000;

/**
 * The per-phone half of sign-in protection (the owner's decision of
 * 2026-11-26). The throttler limits one address; this limits one account,
 * whatever addresses the guesses come from: 10 wrong passwords for a phone
 * within 15 minutes pause that phone for 15 minutes, the right password
 * included.
 *
 * Kept by phone as typed, for phones with no account too, so a pause cannot
 * be used to learn which phones have one. In memory, like the throttler: a
 * restart forgets it, which costs nothing worse than a fresh 10 tries.
 */
@Injectable()
export class LoginPauseService {
  private readonly entries = new Map<string, { failures: number[]; pausedUntil: number }>();

  private keyOf(phone: string): string {
    try {
      return normalizePhone(phone);
    } catch {
      return phone.trim().toLowerCase();
    }
  }

  /** Refuses a phone that is paused. Call before checking the password. */
  assertOpen(phone: string, now = Date.now()): void {
    const e = this.entries.get(this.keyOf(phone));
    if (e && e.pausedUntil > now) {
      const minutes = Math.max(1, Math.ceil((e.pausedUntil - now) / 60_000));
      throw new HttpException(msg('auth.signInPaused', { minutes }), HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  failed(phone: string, now = Date.now()): void {
    const key = this.keyOf(phone);
    const e = this.entries.get(key) ?? { failures: [], pausedUntil: 0 };
    e.failures = e.failures.filter((t) => now - t < WINDOW_MS);
    e.failures.push(now);
    if (e.failures.length >= MAX_FAILURES) {
      e.pausedUntil = now + PAUSE_MS;
      e.failures = [];
    }
    this.entries.delete(key);
    this.entries.set(key, e);
    if (this.entries.size > MAX_KEYS) this.prune(now);
  }

  succeeded(phone: string): void {
    this.entries.delete(this.keyOf(phone));
  }

  private prune(now: number): void {
    for (const [key, e] of this.entries) {
      if (e.pausedUntil <= now && e.failures.every((t) => now - t >= WINDOW_MS)) this.entries.delete(key);
    }
    // Still too many: drop the oldest (Map keeps insertion order, refreshed on each failure).
    for (const key of this.entries.keys()) {
      if (this.entries.size <= MAX_KEYS) break;
      this.entries.delete(key);
    }
  }
}
