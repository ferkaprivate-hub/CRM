/**
 * The platform's Telegram bots, one slot per job (the owner's decision).
 *
 * - `support`: the site's live chat is forwarded to a group and answered there.
 * - `leads`: new sales leads are announced in a group. With no token of its
 *   own it uses the support bot.
 * - `debtors`: posts each course centre group's debtor list into that group's
 *   own Telegram chat every morning, and answers /start with how to set it up.
 * - `miniapp`: its menu button opens the website as a Telegram Mini App, and it
 *   answers anything said to it privately with a button that does the same.
 *   One bot per site (the owner's decision of 2026-12-10).
 *
 * The same token may sit in several slots; that one bot then does each job.
 */
export const TELEGRAM_JOBS = ['support', 'leads', 'debtors', 'miniapp'] as const;
export type TelegramJob = (typeof TELEGRAM_JOBS)[number];

/** The Mini App bot's menu button, as Telegram reports it. */
export interface TelegramMenuButtonDto {
  /** The page the button opens, or null when it is not a Mini App button. */
  url: string | null;
  /** Whether that page is on this site. */
  here: boolean;
  /** The button's label in Telegram. */
  text: string | null;
}

/** Where Telegram delivers a bot's messages. A bot has one such address. */
export interface TelegramWebhookDto {
  /** The address Telegram has, or null when none is set. */
  url: string | null;
  /** Whether that address is this server's. */
  here: boolean;
  /** Telegram's last delivery error, if it reported one. */
  lastError: string | null;
}

export interface TelegramBotSlotDto {
  job: TelegramJob;
  /** The slot has a bot to use, its own or borrowed. */
  configured: boolean;
  /** Leads with no token of its own uses the support bot. */
  borrowedFrom: TelegramJob | null;
  /** The bot's @name without the @, as Telegram reports it. */
  username: string | null;
  /** The group the job posts to. Always null for `debtors`, whose groups are each centre group's own. */
  chatId: string | null;
  /** Null for a job that receives nothing (`leads`), or when there is no bot. */
  webhook: TelegramWebhookDto | null;
  /** `miniapp` only: what its menu button opens. Null for the other jobs, or when there is no bot. */
  menuButton?: TelegramMenuButtonDto | null;
}

export interface TelegramBotsDto {
  slots: TelegramBotSlotDto[];
  /** When the daily debtor lists go out, in the organization's time zone. */
  debtorsTime: string;
}

export interface UpdateTelegramBotDto {
  /** Write-only. Empty or absent keeps the token there is. */
  token?: string;
  /** Support and leads only. Empty clears it. */
  chatId?: string | null;
}

export interface TelegramBotSaveResultDto {
  slot: TelegramBotSlotDto;
  /**
   * Telegram's answer to connecting the bot to this server, when a token was
   * saved. For `miniapp` it covers the webhook and the menu button together.
   */
  connected: { ok: boolean; description?: string } | null;
}

export interface TelegramTestResultDto {
  ok: boolean;
  description?: string;
  /** `noMenuButton`: the Mini App bot works, but its menu button opens no page (changed in @BotFather, say). */
  code?: 'noMenuButton';
}

/** What a group form needs to point people at the debtors bot. */
export interface DebtorsBotDto {
  /** The saved debtors bot's @name, or @eduwayerpbot until one is saved. */
  username: string;
  /** When the lists go out each day, in the organization's time zone. */
  time: string;
}

/** A course centre director's control of the debtors bot, as their profile window shows it. */
export interface DirectorBotDto {
  /** The bot's @name, for the "open the bot" link. */
  botUsername: string;
  /** The Telegram account in control, or null while none is linked. */
  linked: { username: string | null; name: string | null; linkedAt: string } | null;
  /** When the automatic lists go out, `HH:MM`. */
  time: string;
  /** False: no automatic lists; the director can still send one from the bot. */
  auto: boolean;
}

/** A fresh one-time code: shown once, valid until `expiresAt`. */
export interface DirectorBotCodeDto {
  code: string;
  /** Opens the bot with the code already filled in. */
  link: string;
  expiresAt: string;
}

export interface UpdateDirectorBotDto {
  time?: string;
  auto?: boolean;
}

/**
 * A course centre teacher's own link to the centre bot (the debtors bot), as
 * their profile window shows it: the attendance reminders go there.
 */
export interface TeacherBotDto {
  /** The bot's @name, for the "open the bot" link. */
  botUsername: string;
  /** The Telegram account the reminders go to, or null while none is linked. */
  linked: { username: string | null; name: string | null; linkedAt: string } | null;
}
