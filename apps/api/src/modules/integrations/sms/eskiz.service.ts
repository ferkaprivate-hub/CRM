import { Inject, Injectable, Logger } from '@nestjs/common';
import { ENV } from '../../../config/config.module';
import { hasEskiz, type Env } from '../../../config/env';

export interface SmsResult {
  status: 'sent' | 'skipped' | 'failed';
  error?: string;
}

/**
 * Eskiz SMS gateway.
 *
 * Deliberately a no-op when unconfigured rather than a failure. SMS is a
 * courtesy notification, and an outage at the gateway must never be able to
 * fail — or worse, roll back — the account creation that triggered it. Every
 * method resolves; nothing here throws.
 *
 * The auth token is cached until shortly before it expires; Eskiz issues
 * 30-day tokens and re-authenticating per message would be both slow and
 * rate-limited.
 */
@Injectable()
export class EskizService {
  private readonly logger = new Logger(EskizService.name);
  private token: string | null = null;
  private tokenExpiresAt = 0;

  constructor(@Inject(ENV) private readonly env: Env) {}

  get configured(): boolean {
    return hasEskiz(this.env);
  }

  private async authenticate(): Promise<string | null> {
    if (this.token && Date.now() < this.tokenExpiresAt) return this.token;

    try {
      const form = new FormData();
      form.append('email', this.env.ESKIZ_EMAIL!);
      form.append('password', this.env.ESKIZ_PASSWORD!);

      const res = await fetch('https://notify.eskiz.uz/api/auth/login', {
        method: 'POST',
        body: form,
      });
      if (!res.ok) {
        this.logger.warn(`Eskiz auth failed: HTTP ${res.status}`);
        return null;
      }
      const body = (await res.json()) as { data?: { token?: string } };
      const token = body.data?.token;
      if (!token) {
        this.logger.warn('Eskiz auth returned no token');
        return null;
      }
      this.token = token;
      // Tokens last ~30 days; refresh a day early rather than discovering
      // expiry mid-send.
      this.tokenExpiresAt = Date.now() + 29 * 24 * 60 * 60 * 1000;
      return token;
    } catch (error) {
      this.logger.warn(`Eskiz auth error: ${(error as Error).message}`);
      return null;
    }
  }

  /**
   * Send one message. Never throws.
   *
   * `phone` must already be normalized; Eskiz wants digits with no `+`.
   */
  async send(phone: string, message: string): Promise<SmsResult> {
    if (!this.configured) {
      this.logger.log(`SMS not configured — would have sent to ${phone}: ${message.slice(0, 60)}`);
      return { status: 'skipped' };
    }

    const token = await this.authenticate();
    if (!token) return { status: 'failed', error: 'authentication failed' };

    try {
      const form = new FormData();
      form.append('mobile_phone', phone.replace(/\D/g, ''));
      form.append('message', message);
      form.append('from', this.env.ESKIZ_SENDER!);

      const res = await fetch('https://notify.eskiz.uz/api/message/sms/send', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });

      if (!res.ok) {
        const detail = (await res.text()).slice(0, 200);
        this.logger.warn(`Eskiz send failed: HTTP ${res.status} ${detail}`);
        // A 401 means the cached token died early; drop it so the next send
        // re-authenticates instead of failing forever.
        if (res.status === 401) this.token = null;
        return { status: 'failed', error: `HTTP ${res.status}` };
      }
      return { status: 'sent' };
    } catch (error) {
      const message = (error as Error).message;
      this.logger.warn(`Eskiz send error: ${message}`);
      return { status: 'failed', error: message };
    }
  }
}
