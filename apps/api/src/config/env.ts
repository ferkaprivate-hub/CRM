import { z } from 'zod';

/**
 * Environment schema, validated once at boot.
 *
 * Zod is used rather than Nest's built-in Joi option so that a bad environment
 * fails with *every* problem listed at once — the alternative is a fix-restart
 * loop that reveals one missing variable per attempt.
 *
 * Integration credentials are grouped and validated all-or-none. A half-filled
 * credential set is worse than an empty one: the feature looks configured,
 * then fails at the first outbound call.
 */

const bool = z
  .string()
  .transform((v) => v === 'true' || v === '1')
  .pipe(z.boolean());

const optionalString = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v === '' ? undefined : v));

const allOrNone = (label: string, keys: string[]) =>
  function refine(obj: Record<string, unknown>, ctx: z.RefinementCtx) {
    const present = keys.filter((k) => obj[k] !== undefined);
    if (present.length !== 0 && present.length !== keys.length) {
      const missing = keys.filter((k) => obj[k] === undefined);
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${label} is partially configured — missing ${missing.join(', ')}. Set all of ${keys.join(', ')} or none of them.`,
        path: [missing[0]],
      });
    }
  };

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),

    /**
     * Drives every "what month is it" decision. Never `new Date()` inside the
     * finance engine: a UTC server and a Tashkent browser disagree about which
     * month it is for five hours around midnight on the 1st, which would shift
     * every unpaid month by one.
     */
    APP_TIMEZONE: z.string().min(1).default('Asia/Tashkent'),

    /** Connects as `crm_app` — a role WITHOUT bypassrls, so policies apply. */
    DATABASE_URL: z.string().url(),
    /** Platform-admin routes only; still not a superuser. */
    DATABASE_ADMIN_URL: z.string().url(),
    /** Superuser, used solely by the migration runner. */
    DATABASE_MIGRATION_URL: z.string().url(),
    DATABASE_LOGGING: bool.default('false'),

    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
    JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
    JWT_ACCESS_TTL: z.string().default('15m'),
    JWT_REFRESH_TTL: z.string().default('30d'),
    COOKIE_DOMAIN: optionalString,
    COOKIE_SECURE: bool.default('false'),
    /**
     * Put before the access and refresh cookies' names, so two deployments a
     * browser visits never share a session (`test_` on test.eduway.uz; empty,
     * the plain names, on production). The CSRF cookie keeps its name.
     */
    COOKIE_NAME_PREFIX: optionalString.pipe(
      z
        .string()
        .regex(/^[A-Za-z0-9_]+$/, 'COOKIE_NAME_PREFIX may hold only letters, digits and _')
        .optional(),
    ),

    ENCRYPTION_KEY: z
      .string()
      .regex(/^[0-9a-fA-F]{64}$/, 'ENCRYPTION_KEY must be 64 hex characters (32 bytes)'),

    SETUP_TOKEN: optionalString,

    R2_ACCOUNT_ID: optionalString,
    R2_ENDPOINT: optionalString,
    R2_ACCESS_KEY_ID: optionalString,
    R2_SECRET_ACCESS_KEY: optionalString,
    R2_BUCKET: optionalString,
    R2_PUBLIC_BASE_URL: optionalString,

    CF_IMAGES_ACCOUNT_ID: optionalString,
    CF_IMAGES_API_TOKEN: optionalString,
    CF_IMAGES_ACCOUNT_HASH: optionalString,

    TELEGRAM_BOT_TOKEN: optionalString,
    TELEGRAM_GROUP_CHAT_ID: optionalString,
    // A second group, for new sales leads. Kept apart from the support group so
    // the two conversations never mix; the bot is the same one.
    TELEGRAM_LEADS_CHAT_ID: optionalString,
    TELEGRAM_WEBHOOK_SECRET: optionalString,
    TELEGRAM_WEBHOOK_URL: optionalString,
    // Where the Bot API lives. Only ever set to point tests at a fake Telegram.
    TELEGRAM_API_URL: optionalString,

    /**
     * Local checks only, refused in production: a file holding an ISO instant
     * (`2026-12-14T20:31:00+05:00`) that `ClockService` takes as "now" while it
     * exists. It is read again whenever it changes, so a check moves the
     * clock by rewriting it, without restarting the API.
     */
    DEV_CLOCK_FILE: optionalString,
    /** How often the attendance sweep looks for work, in ms; a minute unless a local check wants it faster. */
    ATTENDANCE_TICK_MS: z.coerce.number().int().min(1000).default(60_000),
    /** How often the payment stops look for work, in ms; five minutes unless a local check wants it faster. */
    PAYMENT_STOPS_TICK_MS: z.coerce.number().int().min(1000).default(300_000),

    ESKIZ_EMAIL: optionalString,
    ESKIZ_PASSWORD: optionalString,
    ESKIZ_SENDER: optionalString,

    /**
     * The go2rtc container that turns a camera's RTSP into something a browser
     * can play. Set in compose rather than `.env` — it is an internal address,
     * not a secret — and absent on a deployment with no camera support, which
     * the rooms screen reports instead of failing.
     */
    CAMERA_GATEWAY_URL: optionalString,
    // Gotenberg, which turns a filled-in Word contract into PDF. Absent, contracts
    // are still made and download as Word; only the PDF is unavailable.
    DOCUMENT_CONVERTER_URL: optionalString,
  })
  .superRefine(
    allOrNone('Cloudflare R2', [
      'R2_ACCOUNT_ID',
      'R2_ENDPOINT',
      'R2_ACCESS_KEY_ID',
      'R2_SECRET_ACCESS_KEY',
      'R2_BUCKET',
    ]),
  )
  .superRefine(
    allOrNone('Cloudflare Images', [
      'CF_IMAGES_ACCOUNT_ID',
      'CF_IMAGES_API_TOKEN',
      'CF_IMAGES_ACCOUNT_HASH',
    ]),
  )
  .superRefine(allOrNone('Eskiz SMS', ['ESKIZ_EMAIL', 'ESKIZ_PASSWORD', 'ESKIZ_SENDER']))
  .superRefine((obj, ctx) => {
    if (obj.NODE_ENV === 'production' && obj.DEV_CLOCK_FILE) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'DEV_CLOCK_FILE is for local checks only and must not be set in production.',
        path: ['DEV_CLOCK_FILE'],
      });
    }
    if (obj.NODE_ENV === 'production' && !obj.COOKIE_SECURE) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'COOKIE_SECURE must be true in production — auth cookies would otherwise be sent over plain HTTP.',
        path: ['COOKIE_SECURE'],
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

/** Parse and validate, reporting every problem at once. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (parsed.success) return parsed.data;

  const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`);
  throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
}

/** True when every variable the R2 client needs is present. */
export function hasR2(env: Env): boolean {
  return Boolean(env.R2_ENDPOINT && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY && env.R2_BUCKET);
}

export function hasCloudflareImages(env: Env): boolean {
  return Boolean(env.CF_IMAGES_ACCOUNT_ID && env.CF_IMAGES_API_TOKEN && env.CF_IMAGES_ACCOUNT_HASH);
}

export function hasEskiz(env: Env): boolean {
  return Boolean(env.ESKIZ_EMAIL && env.ESKIZ_PASSWORD && env.ESKIZ_SENDER);
}
