import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { isLanguage, TELEGRAM_FUNCTIONS, TELEGRAM_TOKEN_PATTERN, type Language } from '@edu/contracts';
import type {
  TelegramBotAddedDto,
  TelegramBotDto,
  TelegramBotsDto,
  TelegramConfirmation,
  TelegramFunction,
  TelegramGroupFunction,
  TelegramMenuButtonDto,
  TelegramSwitchResultDto,
  TelegramSwitchWarningDto,
  TelegramTestResultDto,
  TelegramWebhookDto,
} from '@edu/contracts';
import { msg, translate } from '../../../common/i18n';
import { TenantContext } from '../../../common/tenant/tenant-context';
import { TenantRepositoryFactory } from '../../../common/tenant/tenant.repository';
import { Settings } from '../../../database/entities';
import {
  type BotRecord,
  ENV_BOT,
  type InlineKeyboard,
  type TelegramConfig,
  type TelegramResult,
  TelegramService,
  WEBHOOK_PATH,
} from './telegram.service';

/**
 * When the debtors bot posts each group's list, in the organization's time
 * zone, until a centre's director picks another (`settings.debtors_time`).
 */
export const DEBTORS_TIME = '10:00';

/** The bot an update arrived at, and what it does here. */
export interface ActiveBot {
  token: string;
  telegramId: string;
  functions: TelegramFunction[];
}

/** A bot a centre's people are sent to. */
export interface CentreBot {
  telegramId: string;
  username: string;
}

/** A linked person's private message or button press; true when it was theirs to handle. */
export type LinkedControls = (bot: ActiveBot, update: TelegramUpdate) => Promise<boolean>;

/**
 * The debtors bot the owner named, @eduwayerpbot. A group form links to it even
 * while this site has no debtors bot, so the button is always there; the bot
 * the function is switched on for takes its place.
 */
export const DEFAULT_DEBTORS_BOT = 'eduwayerpbot';

/**
 * Where the Mini App opens: sign-in, which sends someone already signed in
 * on to their first page. The site's root is the public front page, which
 * would put an advert and an extra tap between staff and their work.
 */
export const MINI_APP_PATH = '/login';

/** The menu button's label in Telegram (the owner's choice). */
const MENU_BUTTON_TEXT = 'EduWay';

const CHAT_PATTERN = /^-?\d{5,20}$/;

/** Opens a bot so that Telegram offers Start again, whether or not it was started before. */
export const startLink = (username: string, payload = 'connect') => `https://t.me/${username}?start=${payload}`;

const LANGUAGE_NAMES: Record<Language, string> = { uz: 'O‘zbekcha', ru: 'Русский', en: 'English' };

const LANGUAGE_PICKER: InlineKeyboard = {
  inline_keyboard: [
    (['uz', 'ru', 'en'] as const).map((language) => ({ text: LANGUAGE_NAMES[language], callback_data: `lang:${language}` })),
  ],
};

/** The other site an address is on, for the owner to read; the address itself when it is not a URL. */
function siteOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** Who sent something, as Telegram describes them. */
export interface TelegramSender {
  id: number;
  username?: string;
  first_name?: string;
  last_name?: string;
  /** The language their Telegram app is in, e.g. `ru`. */
  language_code?: string;
}

/** The parts of a Telegram update this handles. */
export interface TelegramUpdate {
  message?: {
    message_id: number;
    chat?: { id: number; type?: string };
    from?: TelegramSender;
    text?: string;
    reply_to_message?: { message_id: number };
    /** Telegram's own message, with no text: the group is a supergroup now, with this id. */
    migrate_to_chat_id?: number;
  };
  edited_message?: TelegramUpdate['message'];
  callback_query?: {
    id: string;
    data?: string;
    from?: TelegramSender;
    message?: { message_id?: number; chat?: { id: number } };
  };
}

/** How long the site's own Mini App address is trusted before Telegram is asked again. */
const SITE_URL_TTL_MS = 10 * 60_000;

/**
 * The owner's Telegram page, and what the bots say to people.
 *
 * The owner adds a bot once, by its token, and switches on what it is for. A
 * switch has to be true in Telegram as well as here, so each one talks to
 * Telegram first and is saved only once Telegram has agreed: a function that
 * receives messages points the bot's webhook at this site, the Mini App sets
 * its menu button, and switching off, moving or removing undoes what points
 * here — and only that. If Telegram does not answer, nothing is changed.
 *
 * **A bot is never taken from another site by accident.** Test and production
 * may share one (the owner's decision), and a bot delivers its messages to one
 * address, so a webhook or menu button that points elsewhere comes back as a
 * warning the owner has to say yes to. So does a move, which leaves behind the
 * people connected to the other bot.
 */
@Injectable()
export class TelegramBotsService {
  private director: LinkedControls | null = null;
  private teacher: LinkedControls | null = null;
  private siteUrl: { url: string | null; at: number } | null = null;
  private tail: Promise<unknown> = Promise.resolve();
  private readonly settings;

  constructor(
    private readonly telegram: TelegramService,
    repos: TenantRepositoryFactory,
    private readonly tenant: TenantContext,
  ) {
    this.settings = repos.forEntity(Settings);
  }

  /**
   * The centre director's controls (the debtors module) see a private message
   * or a button press first. Registered from there, so this module does not
   * have to import the one that already imports it.
   */
  useDirectorControls(controls: LinkedControls): void {
    this.director = controls;
  }

  /**
   * A course centre teacher's link (the attendance module), offered an update
   * after the director's controls: a one-time code that is not a director's,
   * or a message from a linked teacher.
   */
  useTeacherControls(controls: LinkedControls): void {
    this.teacher = controls;
  }

  /**
   * An "Open EduWay" button for a private message, opening this site as a Mini
   * App: the page the site's own Mini App bot's menu button opens (one bot per
   * site, so never the other site's). None while the Mini App is off here.
   */
  async openEduWay(language: Language): Promise<InlineKeyboard | undefined> {
    if (!this.siteUrl || Date.now() - this.siteUrl.at > SITE_URL_TTL_MS) {
      const token = (await this.telegram.config()).on.miniapp?.token;
      const button = token ? await this.telegram.menuButton(token) : null;
      const url = button?.ok && button.result?.type === 'web_app' ? (button.result.web_app?.url ?? null) : null;
      // A failed lookup is not remembered: the next message asks again.
      if (token && !button?.answered) return undefined;
      this.siteUrl = { url, at: Date.now() };
    }
    const url = this.siteUrl.url;
    return url ? { inline_keyboard: [[{ text: translate(language, 'miniAppBot.open'), web_app: { url } }]] } : undefined;
  }

  /** The time the caller's centre posts its lists; the default outside one. */
  async centreTime(): Promise<string> {
    if (!this.tenant.organizationId) return DEBTORS_TIME;
    const row = await this.settings.findOne({ where: {} });
    return row?.debtorsTime ?? DEBTORS_TIME;
  }

  /** The bots the course centres' people talk to, or null for a function that is off here. */
  async centreBots(): Promise<{ debtors: CentreBot | null; attendance: CentreBot | null }> {
    const { on } = await this.telegram.config();
    const of = (bot: BotRecord | undefined): CentreBot | null =>
      bot ? { telegramId: bot.telegramId, username: bot.username ?? DEFAULT_DEBTORS_BOT } : null;
    return { debtors: of(on.debtors), attendance: of(on.attendance) };
  }

  // ── The owner's page ──────────────────────────────────────────────────

  async page(baseUrl: string): Promise<TelegramBotsDto> {
    const config = await this.telegram.config();
    const bots = await Promise.all(config.bots.map((bot) => this.describe(bot, config, baseUrl)));
    return { bots, groups: { support: config.groupChatId, leads: config.leadsChatId } };
  }

  /** A bot's card. Telegram is asked where its messages arrive and what its button opens: the truth, not what was saved. */
  private async describe(bot: BotRecord, config: TelegramConfig, baseUrl: string): Promise<TelegramBotDto> {
    const functions = this.telegram.functionsOf(config, bot);
    const [info, button, username] = await Promise.all([
      this.telegram.webhookInfo(bot.token),
      functions.includes('miniapp') ? this.telegram.menuButton(bot.token) : null,
      bot.username ?? this.lookUpName(bot),
    ]);
    return {
      id: bot.id,
      username,
      functions,
      webhook: info.ok ? this.webhookOf(info, baseUrl) : null,
      menuButton: button?.ok ? this.menuButtonOf(button, baseUrl) : null,
      error: info.ok ? null : (info.description ?? '—'),
    };
  }

  private webhookOf(info: TelegramResult<{ url?: string; last_error_message?: string }>, baseUrl: string): TelegramWebhookDto {
    const url = info.result?.url || null;
    return {
      url,
      here: url !== null && url.startsWith(`${baseUrl}${WEBHOOK_PATH}`),
      lastError: info.result?.last_error_message ?? null,
    };
  }

  private menuButtonOf(button: Awaited<ReturnType<TelegramService['menuButton']>>, baseUrl: string): TelegramMenuButtonDto {
    const url = button.result?.type === 'web_app' ? (button.result.web_app?.url ?? null) : null;
    return { url, here: url !== null && url.startsWith(`${baseUrl}/`) };
  }

  /** A bot saved before names were kept: ask once, and keep the answer. */
  private async lookUpName(bot: BotRecord): Promise<string | null> {
    const me = await this.telegram.getMe(bot.token);
    const name = me.ok ? (me.result?.username ?? null) : null;
    if (name && bot.id !== ENV_BOT) await this.telegram.updateBot(bot.id, { username: name });
    return name;
  }

  /**
   * One change to the bots at a time. Each reads what is on, talks to Telegram
   * and then saves, so two at once — one switching the webhook on, the other
   * clearing it because nothing needed it — could leave a live function deaf.
   */
  private serial<T>(work: () => Promise<T>): Promise<T> {
    const next = this.tail.then(work, work);
    this.tail = next.catch(() => undefined);
    return next;
  }

  /**
   * Add a bot by its token, with nothing switched on. Telegram is asked whose
   * it is first, so a typo is refused there and then. A bot that is here
   * already is refused too, unless the token is a new one (the old was revoked
   * in @BotFather): that takes its place, and what the bot does stays on.
   */
  add(raw: string): Promise<TelegramBotAddedDto> {
    return this.serial(async () => {
      const token = raw.trim();
      if (!TELEGRAM_TOKEN_PATTERN.test(token)) throw new BadRequestException(msg('telegram.tokenShape'));
      const me = await this.telegram.getMe(token);
      if (!me.ok || !me.result) {
        throw new BadRequestException(me.answered ? msg('telegram.badToken', { reason: me.description ?? '—' }) : msg('telegram.noAnswer'));
      }
      const username = me.result.username ?? null;
      const config = await this.adoptEnv();
      const same = config.bots.filter((b) => b.telegramId === TelegramService.botIdOf(token));
      if (same.some((b) => b.token === token)) throw new BadRequestException(msg('telegram.alreadyAdded', { bot: `@${username ?? '—'}` }));
      if (same.length === 0) return { id: await this.telegram.addBot(token, username), username, replaced: false };
      for (const bot of same) await this.telegram.updateBot(bot.id, { token, username });
      return { id: same[0].id, username, replaced: true };
    });
  }

  /**
   * Switch a function on for a bot — moving it from whichever bot it is on — or
   * off. What needs the owner's yes first comes back as a warning, and then
   * nothing has changed.
   */
  setFunction(
    botId: string,
    fn: TelegramFunction,
    on: boolean,
    confirmed: TelegramConfirmation[],
    baseUrl: string,
  ): Promise<TelegramSwitchResultDto> {
    return this.serial(async () => {
      const config = await this.adoptEnv();
      const bot = this.find(config, botId);
      const current = config.on[fn];
      if (!on) {
        if (current?.id === bot.id) {
          await this.release(bot, [fn], config, baseUrl);
          await this.telegram.assign(fn, null);
          if (fn === 'miniapp') this.siteUrl = null;
        }
        return { warning: null };
      }
      if (current?.id === bot.id) return { warning: null };

      const elsewhere = await this.elsewhere(bot, [fn], baseUrl);
      const people = await this.telegram.leftBehind(fn, bot.telegramId);
      const needs: TelegramConfirmation[] = [...elsewhere.needs];
      if (current) needs.unshift('move');
      else if (people.teachers + people.directors > 0) needs.unshift('reconnect');
      if (needs.some((need) => !confirmed.includes(need))) {
        return { warning: { ...elsewhere, ...people, needs, movesFrom: current?.username ?? null } };
      }
      await this.connectBot(bot, [fn], baseUrl);
      // Two rows of one bot (an old token beside a new one) share its webhook and button.
      if (current && current.telegramId !== bot.telegramId) await this.release(current, [fn], config, baseUrl);
      await this.telegram.assign(fn, bot.id);
      if (fn === 'miniapp') this.siteUrl = null;
      return { warning: null };
    });
  }

  /**
   * Point a bot at this site for what it already does: after a deploy or a
   * move of the site, or a bot whose messages another site took over. Taking
   * it from another site needs the owner's yes.
   */
  connect(botId: string, confirmed: TelegramConfirmation[], baseUrl: string): Promise<TelegramSwitchResultDto> {
    return this.serial(async () => {
      const config = await this.adoptEnv();
      const bot = this.find(config, botId);
      const functions = this.telegram.functionsOf(config, bot);
      const elsewhere = await this.elsewhere(bot, functions, baseUrl);
      if (elsewhere.needs.some((need) => !confirmed.includes(need))) {
        return { warning: { ...elsewhere, movesFrom: null, teachers: 0, directors: 0, chats: 0 } };
      }
      await this.connectBot(bot, functions, baseUrl);
      this.siteUrl = null;
      return { warning: null };
    });
  }

  /** Forget a bot. Its functions stop, and its webhook and menu button are cleared if they point at this site. */
  remove(botId: string, baseUrl: string): Promise<void> {
    return this.serial(async () => {
      const config = await this.adoptEnv();
      const bot = this.find(config, botId);
      await this.release(bot, [...TELEGRAM_FUNCTIONS], config, baseUrl);
      await this.telegram.deleteBot(bot);
      this.siteUrl = null;
    });
  }

  async test(botId: string): Promise<TelegramTestResultDto> {
    const config = await this.telegram.config();
    return this.telegram.test(config, this.find(config, botId));
  }

  async setGroup(fn: TelegramGroupFunction, raw: string | null): Promise<void> {
    const chatId = raw?.trim() || null;
    if (chatId && !CHAT_PATTERN.test(chatId)) throw new BadRequestException(msg('validation.chatId'));
    await this.telegram.saveSettings(fn === 'support' ? { groupChatId: chatId } : { leadsChatId: chatId });
  }

  private find(config: TelegramConfig & { adopted?: BotRecord }, botId: string): BotRecord {
    // The page may still call the environment's bot `env`, and `adoptEnv` has just given it a row.
    const bot = config.bots.find((b) => b.id === botId) ?? (botId === ENV_BOT ? config.adopted : undefined);
    if (!bot) throw new NotFoundException(msg('telegram.botNotFound'));
    return bot;
  }

  /**
   * The environment's bot becomes a saved one the first time the owner changes
   * anything, with live chat and leads on as they were: from then on what is
   * on is what the page says, and `TELEGRAM_BOT_TOKEN` is not read again.
   */
  private async adoptEnv(): Promise<TelegramConfig & { adopted?: BotRecord }> {
    const config = await this.telegram.config();
    const bot = config.fromEnv.length ? config.on[config.fromEnv[0]] : undefined;
    if (!bot) return config;
    const id = bot.id === ENV_BOT ? await this.telegram.addBot(bot.token, await this.lookUpName(bot)) : bot.id;
    for (const fn of config.fromEnv) await this.telegram.assign(fn, id);
    const saved = await this.telegram.config();
    return { ...saved, adopted: saved.bots.find((b) => b.id === id) };
  }

  // ── In Telegram ───────────────────────────────────────────────────────

  /**
   * What another site would lose if this one took the bot for these functions:
   * its messages, its menu button. A refusal when Telegram does not say, since
   * a bot must never be taken unknowingly.
   */
  private async elsewhere(
    bot: BotRecord,
    functions: TelegramFunction[],
    baseUrl: string,
  ): Promise<Pick<TelegramSwitchWarningDto, 'needs' | 'webhookSite' | 'menuButtonSite'>> {
    const webhook = functions.some(TelegramService.receives)
      ? this.webhookOf(this.answered(await this.telegram.webhookInfo(bot.token)), baseUrl)
      : null;
    const button = functions.includes('miniapp')
      ? this.menuButtonOf(this.answered(await this.telegram.menuButton(bot.token)), baseUrl)
      : null;
    const webhookSite = webhook?.url && !webhook.here ? siteOf(webhook.url) : null;
    const menuButtonSite = button?.url && !button.here ? siteOf(button.url) : null;
    return {
      needs: [...(webhookSite ? (['webhook'] as const) : []), ...(menuButtonSite ? (['menuButton'] as const) : [])],
      webhookSite,
      menuButtonSite,
    };
  }

  /** Make a bot work here: its messages arrive at this site, and the Mini App's button opens it. */
  private async connectBot(bot: BotRecord, functions: TelegramFunction[], baseUrl: string): Promise<void> {
    if (functions.some(TelegramService.receives)) this.answered(await this.telegram.connect(bot.token, baseUrl));
    if (functions.includes('miniapp')) this.answered(await this.setUpMiniApp(bot.token, baseUrl));
  }

  /**
   * Undo in Telegram what a bot will no longer do here: the Mini App's menu
   * button goes back to Telegram's own, and once nothing it does receives
   * messages its webhook is cleared. Both only if they point at this site: a
   * bot another site is using is left exactly as it is.
   */
  private async release(bot: BotRecord, stopping: TelegramFunction[], config: TelegramConfig, baseUrl: string): Promise<void> {
    const left = this.telegram
      .functionsOfTelegramId(config, bot.telegramId)
      .filter((fn) => !(stopping.includes(fn) && config.on[fn]?.id === bot.id));
    // A revoked token is answered with a refusal: there is nothing to tidy up
    // after it, and it must not keep the owner from moving on.
    const button =
      stopping.includes('miniapp') && !left.includes('miniapp')
        ? this.reachable(await this.telegram.menuButton(bot.token))
        : null;
    if (button?.ok && this.menuButtonOf(button, baseUrl).here) {
      this.reachable(await this.telegram.call(bot.token, 'setChatMenuButton', { menu_button: { type: 'default' } }));
    }
    if (!stopping.some(TelegramService.receives) || left.some(TelegramService.receives)) return;
    const info = this.reachable(await this.telegram.webhookInfo(bot.token));
    if (info.ok && this.webhookOf(info, baseUrl).here) this.reachable(await this.telegram.disconnect(bot.token));
  }

  /** Telegram's answer, or a refusal the owner can act on: it did not answer, or it said no. */
  private answered<T extends TelegramResult>(result: T): T {
    this.reachable(result);
    if (!result.ok) throw new BadRequestException(msg('telegram.refused', { reason: result.description ?? '—' }));
    return result;
  }

  /** Telegram answered, whatever it said. */
  private reachable<T extends TelegramResult>(result: T): T {
    if (!result.answered) throw new BadRequestException(msg('telegram.noAnswer'));
    return result;
  }

  /**
   * Make a bot open this site: its menu button (the one beside the message
   * box in every private chat) opens the Mini App on the host the owner is
   * using, labelled "EduWay". Its /start command and descriptions follow, in
   * three languages; they are a courtesy, so only the button is reported.
   */
  private async setUpMiniApp(token: string, baseUrl: string): Promise<TelegramResult> {
    const button = await this.telegram.call(token, 'setChatMenuButton', {
      menu_button: { type: 'web_app', text: MENU_BUTTON_TEXT, web_app: { url: `${baseUrl}${MINI_APP_PATH}` } },
    });
    // Uzbek for everyone whose Telegram is in another language, as on the site.
    const languages: { code?: string; language: Language }[] = [
      { language: 'uz' },
      { code: 'ru', language: 'ru' },
      { code: 'en', language: 'en' },
    ];
    await Promise.all(
      languages.flatMap(({ code, language }) => {
        const scope = code ? { language_code: code } : {};
        return [
          this.telegram.call(token, 'setMyCommands', {
            commands: [{ command: 'start', description: translate(language, 'miniAppBot.command') }],
            ...scope,
          }),
          this.telegram.call(token, 'setMyDescription', { description: translate(language, 'miniAppBot.description'), ...scope }),
          this.telegram.call(token, 'setMyShortDescription', {
            short_description: translate(language, 'miniAppBot.shortDescription'),
            ...scope,
          }),
        ];
      }),
    );
    return button;
  }

  /**
   * What the Mini App bot says, if the update is for it: anything said to it
   * privately gets a short greeting with an "Open EduWay" button, in the
   * language the person's Telegram is in (Uzbek for any other), with buttons
   * to read it in the other two. In groups it says nothing. True when handled.
   */
  async handleMiniAppUpdate(token: string, update: TelegramUpdate, baseUrl: string): Promise<boolean> {
    const query = update.callback_query;
    if (query) {
      const language = query.data?.startsWith('m:lang:') ? query.data.slice(7) : null;
      if (!language || !isLanguage(language)) return false;
      await this.telegram.call(token, 'answerCallbackQuery', { callback_query_id: query.id });
      const chatId = query.message?.chat?.id;
      const messageId = query.message?.message_id;
      if (chatId === undefined) return true;
      const greeting = await this.miniAppGreeting(token, language, baseUrl);
      const edited = messageId
        ? await this.telegram.call(token, 'editMessageText', { chat_id: chatId, message_id: messageId, text: greeting.text, reply_markup: greeting.keyboard })
        : null;
      if (!edited?.ok && !/not modified/i.test(edited?.description ?? '')) {
        await this.telegram.send(token, chatId, greeting.text, { keyboard: greeting.keyboard });
      }
      return true;
    }

    const message = update.message;
    if (!message?.chat || message.chat.type !== 'private') return false;
    const code = message.from?.language_code?.slice(0, 2).toLowerCase();
    const greeting = await this.miniAppGreeting(token, isLanguage(code) ? code : 'uz', baseUrl);
    await this.telegram.send(token, message.chat.id, greeting.text, { keyboard: greeting.keyboard });
    return true;
  }

  /**
   * The greeting and its buttons. The "Open EduWay" button opens what the menu
   * button opens, so the two cannot disagree; this server's own page when the
   * menu button opens none.
   */
  private async miniAppGreeting(token: string, language: Language, baseUrl: string): Promise<{ text: string; keyboard: InlineKeyboard }> {
    const button = await this.telegram.menuButton(token);
    const url = (button.ok && button.result?.type === 'web_app' ? button.result.web_app?.url : null) ?? `${baseUrl}${MINI_APP_PATH}`;
    const others = (['uz', 'ru', 'en'] as const).filter((other) => other !== language);
    return {
      text: translate(language, 'miniAppBot.greeting'),
      keyboard: {
        inline_keyboard: [
          [{ text: translate(language, 'miniAppBot.open'), web_app: { url } }],
          others.map((other) => ({ text: LANGUAGE_NAMES[other], callback_data: `m:lang:${other}` })),
        ],
      },
    };
  }

  /**
   * What a centres' bot (debtors, attendance or both) does with an update, if
   * it is one for it: the director's controls see it first, then a linked
   * teacher's; anything else said to it in a private chat gets the language
   * buttons, and a button pressed gets the setup steps in that language — how
   * to connect a group, or on a bot that only does attendance, how to connect
   * oneself. In groups it says nothing. True when handled.
   */
  async handleCentreUpdate(bot: ActiveBot, update: TelegramUpdate): Promise<boolean> {
    const chat = update.callback_query?.message?.chat?.id ?? (update.message?.chat?.type === 'private' ? update.message.chat.id : undefined);
    if (chat !== undefined) await this.telegram.started(String(chat), bot.telegramId);
    if (this.director && (await this.director(bot, update))) return true;
    if (this.teacher && (await this.teacher(bot, update))) return true;
    const { token, functions } = bot;
    const debtors = functions.includes('debtors');
    // Attendance and the Mini App on one bot: a stranger is better served by the way in.
    if (!debtors && functions.includes('miniapp')) return false;
    const query = update.callback_query;
    if (query) {
      const language = query.data?.startsWith('lang:') ? query.data.slice(5) : null;
      if (!language || !isLanguage(language)) return false;
      await this.telegram.call(token, 'answerCallbackQuery', { callback_query_id: query.id });
      const chatId = query.message?.chat?.id;
      if (chatId !== undefined) {
        const text = debtors
          ? translate(language, 'telegramBot.instructions', { time: DEBTORS_TIME })
          : translate(language, 'attendanceBot.instructions');
        await this.telegram.send(token, chatId, text);
      }
      return true;
    }

    const message = update.message;
    if (message?.chat && message.chat.type === 'private') {
      await this.telegram.send(token, message.chat.id, 'Tilni tanlang · Выберите язык · Choose a language', {
        keyboard: LANGUAGE_PICKER,
      });
      return true;
    }
    return false;
  }
}
