/**
 * What the platform's Telegram bots can do (the owner's design of 2026-12-12).
 * The owner adds a bot once, by its token, and switches its functions on; each
 * function is off, or on for exactly one bot, and one bot may do several.
 *
 * - `support`: the site's live chat is forwarded to a group and answered there.
 * - `leads`: new sales leads and sign-ups are announced in a group.
 * - `debtors`: posts each course centre group's debtor list into that group's
 *   own Telegram chat every day, and gives the centre's director a menu.
 * - `attendance`: reminds a centre's teachers, posts the 21:00 table to parents
 *   and tells the director about lessons with no attendance.
 * - `miniapp`: its menu button opens the website as a Telegram Mini App, and it
 *   answers anything said to it privately with a button that does the same.
 *
 * In this order on the page.
 */
export const TELEGRAM_FUNCTIONS = ['support', 'leads', 'debtors', 'attendance', 'miniapp'] as const;
export type TelegramFunction = (typeof TELEGRAM_FUNCTIONS)[number];

/** The functions that post to a group the owner names; the others find their chats themselves. */
export const TELEGRAM_GROUP_FUNCTIONS = ['support', 'leads'] as const;
export type TelegramGroupFunction = (typeof TELEGRAM_GROUP_FUNCTIONS)[number];

/** The functions that answer people, so Telegram must deliver the bot's messages to this site. */
export const TELEGRAM_RECEIVING_FUNCTIONS: readonly TelegramFunction[] = ['support', 'debtors', 'attendance', 'miniapp'];

/** What a token from @BotFather looks like: the bot's id, a colon and a secret. */
export const TELEGRAM_TOKEN_PATTERN = /^\d{5,20}:[A-Za-z0-9_-]{30,100}$/;

/** A Mini App bot's menu button, as Telegram reports it. */
export interface TelegramMenuButtonDto {
  /** The page the button opens, or null when it is not a Mini App button. */
  url: string | null;
  /** Whether that page is on this site. */
  here: boolean;
}

/** Where Telegram delivers a bot's messages. A bot has one such address. */
export interface TelegramWebhookDto {
  /** The address Telegram has, or null when none is set. */
  url: string | null;
  /** Whether that address is this site's. */
  here: boolean;
  /** Telegram's last delivery error, if it reported one. */
  lastError: string | null;
}

export interface TelegramBotDto {
  /** The bot's id here; `env` for one that still comes from the server's environment. */
  id: string;
  /** The bot's @name without the @, as Telegram reports it. */
  username: string | null;
  /** The functions that are on for this bot. */
  functions: TelegramFunction[];
  /** Null when Telegram did not say (`error` has why). */
  webhook: TelegramWebhookDto | null;
  /** Only while the bot's Mini App is on: what its menu button opens. */
  menuButton: TelegramMenuButtonDto | null;
  /** Why Telegram would not answer for this token (revoked, say), or null. */
  error: string | null;
}

export interface TelegramBotsDto {
  bots: TelegramBotDto[];
  /** The groups live chat and leads post to, whichever bot does it. */
  groups: Record<TelegramGroupFunction, string | null>;
}

export interface AddTelegramBotDto {
  /** Write-only: checked with Telegram, kept encrypted and never returned. */
  token: string;
}

export interface TelegramBotAddedDto {
  id: string;
  username: string | null;
  /** The bot was here already: its new token took the old one's place, its functions stayed. */
  replaced: boolean;
}

/**
 * Something the owner has to say yes to before a switch goes on:
 *
 * - `move`: the function is on another bot, and leaves it.
 * - `reconnect`: people are connected to a bot this is not, and a Telegram bot
 *   cannot write to someone who never started it.
 * - `webhook`: the bot's messages arrive at another site, which would stop
 *   getting them.
 * - `menuButton`: the bot's menu button opens another site.
 */
export type TelegramConfirmation = 'move' | 'reconnect' | 'webhook' | 'menuButton';

export interface TelegramSwitchWarningDto {
  needs: TelegramConfirmation[];
  /** The @name of the bot the function is on now. */
  movesFrom: string | null;
  /** Centre teachers and directors who connected their Telegram to another bot and must start this one. */
  teachers: number;
  directors: number;
  /** Centre groups with a Telegram chat the function posts to: the new bot has to be added to each. */
  chats: number;
  /** The other site the bot's messages arrive at. */
  webhookSite: string | null;
  /** The other site its menu button opens. */
  menuButtonSite: string | null;
}

export interface UpdateTelegramFunctionDto {
  on: boolean;
  /** What the owner has said yes to; anything missing comes back as a warning and nothing changes. */
  confirmed?: TelegramConfirmation[];
}

export interface TelegramSwitchResultDto {
  /** Not null: nothing has changed, and these need the owner's yes first. */
  warning: TelegramSwitchWarningDto | null;
}

export interface UpdateTelegramGroupDto {
  /** A group's id, a negative number such as -1001234567890. Empty clears it. */
  chatId: string | null;
}

export interface TelegramTestResultDto {
  /** Telegram knows the bot. */
  ok: boolean;
  username: string | null;
  /** Telegram's reason when it does not. */
  description?: string;
  /** What could be tried of the functions that are on: a line posted to a group, the Mini App's button. */
  functions: {
    function: TelegramFunction;
    ok: boolean;
    /** `noGroup`: no group ID yet. `noMenuButton`: its menu button opens no page (changed in @BotFather, say). */
    code?: 'noGroup' | 'noMenuButton';
    description?: string;
  }[];
}

/** What a group form needs to point people at the right bots. */
export interface DebtorsBotDto {
  /** The debtors bot's @name, or @eduwayerpbot until the function is on. */
  username: string;
  /** The bot that posts the attendance tables to parents, or null while that is off. */
  attendanceUsername: string | null;
  /** When the lists go out each day, in the organization's time zone. */
  time: string;
}

/** A course centre director's control of the centre's bots, as their profile window shows it. */
export interface DirectorBotDto {
  /** The @name of the bot a code goes to: the debtors bot, or the attendance one while only that is on. */
  botUsername: string;
  /** The Telegram account in control, or null while none is linked. */
  linked: { username: string | null; name: string | null; linkedAt: string } | null;
  /**
   * The centre's bots the linked account has not started, so they cannot write
   * to it: a function that moved to another bot, or attendance on a bot of its
   * own. Opening one and pressing Start is enough. Empty while none is linked.
   */
  reconnect: { username: string; functions: ('debtors' | 'attendance')[] }[];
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
 * A course centre teacher's own link to the attendance bot, as their profile
 * window shows it: the attendance reminders go there.
 */
export interface TeacherBotDto {
  /** The attendance bot's @name, or null while no bot does attendance. */
  botUsername: string | null;
  /** The Telegram account the reminders go to, or null while none is linked. */
  linked: { username: string | null; name: string | null; linkedAt: string } | null;
  /** The account is linked through another bot and must start this one before it can be written to. */
  reconnect: boolean;
}
