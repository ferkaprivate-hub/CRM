import { BadRequestException, Injectable } from '@nestjs/common';
import { isLanguage, TELEGRAM_JOBS, type Language } from '@edu/contracts';
import type {
  TelegramBotSaveResultDto,
  TelegramBotSlotDto,
  TelegramBotsDto,
  TelegramJob,
  TelegramMenuButtonDto,
  TelegramWebhookDto,
} from '@edu/contracts';
import { msg, translate } from '../../../common/i18n';
import { TenantContext } from '../../../common/tenant/tenant-context';
import { TenantRepositoryFactory } from '../../../common/tenant/tenant.repository';
import { Settings, type TelegramSettings } from '../../../database/entities';
import { type InlineKeyboard, type TelegramConfig, type TelegramResult, TelegramService, WEBHOOK_PATH } from './telegram.service';

/**
 * When the debtors bot posts each group's list, in the organization's time
 * zone, until a centre's director picks another (`settings.debtors_time`).
 */
export const DEBTORS_TIME = '10:00';

/** A director's private message or button press; true when it was theirs to handle. */
export type DirectorControls = (token: string, update: TelegramUpdate) => Promise<boolean>;

/**
 * The debtors bot the owner named, @eduwayerpbot. A group form links to it even
 * before its token is saved on a server, so the button is always there; a bot
 * saved in the slot takes its place.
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

const TOKEN_FIELD = {
  support: 'botToken',
  leads: 'leadsBotToken',
  debtors: 'debtorsBotToken',
  miniapp: 'miniappBotToken',
} as const;
const NAME_FIELD = {
  support: 'supportBotUsername',
  leads: 'leadsBotUsername',
  debtors: 'debtorsBotUsername',
  miniapp: 'miniappBotUsername',
} as const;
const CHAT_PATTERN = /^-?\d{5,20}$/;

const LANGUAGE_NAMES: Record<Language, string> = { uz: 'O‘zbekcha', ru: 'Русский', en: 'English' };

const LANGUAGE_PICKER: InlineKeyboard = {
  inline_keyboard: [
    (['uz', 'ru', 'en'] as const).map((language) => ({ text: LANGUAGE_NAMES[language], callback_data: `lang:${language}` })),
  ],
};

/** Two of Telegram's answers as one: ok only if both are, with the reasons of those that failed. */
function merge(
  first: TelegramBotSaveResultDto['connected'],
  second: TelegramResult,
): NonNullable<TelegramBotSaveResultDto['connected']> {
  const answers = first ? [first, second] : [second];
  const reasons = answers.filter((a) => !a.ok && a.description).map((a) => a.description);
  return { ok: answers.every((a) => a.ok), description: reasons.join(' · ') || undefined };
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
  };
  edited_message?: TelegramUpdate['message'];
  callback_query?: {
    id: string;
    data?: string;
    from?: TelegramSender;
    message?: { message_id?: number; chat?: { id: number } };
  };
}

/**
 * The admin panel's bot slots, and what the debtors bot says to people.
 *
 * A slot is a job (`TelegramJob`) with a token. Saving a token asks Telegram
 * whose it is — a typo is refused there and then — keeps the bot's @name, and
 * for a job that receives messages points the bot's updates at this server.
 * Test and production may share one bot (the owner's decision), and a bot has
 * one address, so the slot also says which server the bot is answering on.
 */
/** How long the site's own Mini App address is trusted before Telegram is asked again. */
const SITE_URL_TTL_MS = 10 * 60_000;

@Injectable()
export class TelegramBotsService {
  private director: DirectorControls | null = null;
  private teacher: DirectorControls | null = null;
  private siteUrl: { url: string | null; at: number } | null = null;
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
  useDirectorControls(controls: DirectorControls): void {
    this.director = controls;
  }

  /**
   * A course centre teacher's link to the same bot (the attendance module),
   * offered an update after the director's controls: a one-time code that is
   * not a director's, or a message from a linked teacher.
   */
  useTeacherControls(controls: DirectorControls): void {
    this.teacher = controls;
  }

  /**
   * An "Open EduWay" button for a private message, opening this site as a Mini
   * App: the page the site's own Mini App bot's menu button opens (one bot per
   * site, so never the other site's). None while this site has no Mini App bot.
   */
  async openEduWay(language: Language): Promise<InlineKeyboard | undefined> {
    if (!this.siteUrl || Date.now() - this.siteUrl.at > SITE_URL_TTL_MS) {
      const token = (await this.telegram.config()).miniappBotToken;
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

  async slots(baseUrl: string): Promise<TelegramBotsDto> {
    const config = await this.telegram.config();
    const slots = await Promise.all(TELEGRAM_JOBS.map((job) => this.slot(job, config, baseUrl)));
    return { slots, debtorsTime: DEBTORS_TIME };
  }

  private async slot(job: TelegramJob, config: TelegramConfig, baseUrl: string): Promise<TelegramBotSlotDto> {
    const token = this.telegram.tokenFor(config, job);
    const borrowed = job === 'leads' && !config.leadsBotToken && token !== null;
    const username = borrowed ? config.supportBotUsername : config[NAME_FIELD[job]];
    return {
      job,
      configured: token !== null,
      borrowedFrom: borrowed ? 'support' : null,
      username: username ?? (token ? await this.lookUpName(job, token, borrowed) : null),
      chatId: job === 'support' ? config.groupChatId : job === 'leads' ? config.leadsChatId : null,
      webhook: token && job !== 'leads' ? await this.webhook(token, baseUrl) : null,
      menuButton: token && job === 'miniapp' ? await this.menuButtonOf(token, baseUrl) : null,
    };
  }

  /** What the Mini App bot's menu button opens, as Telegram has it: the truth, not what was saved. */
  private async menuButtonOf(token: string, baseUrl: string): Promise<TelegramMenuButtonDto> {
    const button = await this.telegram.menuButton(token);
    const webApp = button.ok && button.result?.type === 'web_app' ? button.result : null;
    const url = webApp?.web_app?.url ?? null;
    return { url, here: url !== null && url.startsWith(`${baseUrl}/`), text: webApp?.text ?? null };
  }

  /** A bot saved before names were kept: ask once, and keep the answer. */
  private async lookUpName(job: TelegramJob, token: string, borrowed: boolean): Promise<string | null> {
    const me = await this.telegram.getMe(token);
    const name = me.ok ? (me.result?.username ?? null) : null;
    if (name) await this.telegram.saveConfig({ [NAME_FIELD[borrowed ? 'support' : job]]: name });
    return name;
  }

  private async webhook(token: string, baseUrl: string): Promise<TelegramWebhookDto> {
    const info = await this.telegram.webhookInfo(token);
    const url = info.ok ? info.result?.url || null : null;
    return {
      url,
      here: url !== null && url.startsWith(`${baseUrl}${WEBHOOK_PATH}`),
      lastError: info.ok ? (info.result?.last_error_message ?? null) : (info.description ?? null),
    };
  }

  async save(job: TelegramJob, dto: { token?: string; chatId?: string | null }, baseUrl: string): Promise<TelegramBotSaveResultDto> {
    const patch: Partial<TelegramSettings> = {};
    let connected: TelegramBotSaveResultDto['connected'] = null;

    // Only live chat and leads post to a group of their own.
    if ((job === 'support' || job === 'leads') && dto.chatId !== undefined) {
      const chatId = dto.chatId?.trim() || null;
      if (chatId && !CHAT_PATTERN.test(chatId)) throw new BadRequestException(msg('validation.chatId'));
      patch[job === 'support' ? 'groupChatId' : 'leadsChatId'] = chatId;
    }

    const token = dto.token?.trim();
    if (token) {
      const me = await this.telegram.getMe(token);
      if (!me.ok || !me.result) {
        throw new BadRequestException(msg('telegram.badToken', { reason: me.description ?? '—' }));
      }
      patch[TOKEN_FIELD[job]] = token;
      patch[NAME_FIELD[job]] = me.result.username ?? null;
      // Leads only posts; the others answer people, so Telegram must know
      // where to send what is said to them.
      if (job !== 'leads') {
        const r = await this.telegram.connect(token, baseUrl);
        connected = { ok: r.ok, description: r.description };
      }
      if (job === 'miniapp') connected = merge(connected, await this.setUpMiniApp(token, baseUrl));
    }

    if (Object.keys(patch).length) await this.telegram.saveConfig(patch);
    const config = await this.telegram.config();
    return { slot: await this.slot(job, config, baseUrl), connected };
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
   * What the debtors bot does with an update, if it is one for it: anything
   * said to it in a private chat gets the language buttons, and a button
   * pressed gets the setup steps in that language. In groups it says nothing;
   * it is only there to post the morning's list. True when handled.
   */
  async handleDebtorsUpdate(token: string, update: TelegramUpdate): Promise<boolean> {
    if (this.director && (await this.director(token, update))) return true;
    if (this.teacher && (await this.teacher(token, update))) return true;
    const query = update.callback_query;
    if (query) {
      const language = query.data?.startsWith('lang:') ? query.data.slice(5) : null;
      if (!language || !isLanguage(language)) return false;
      await this.telegram.call(token, 'answerCallbackQuery', { callback_query_id: query.id });
      const chatId = query.message?.chat?.id;
      if (chatId !== undefined) {
        await this.telegram.send(token, chatId, translate(language, 'telegramBot.instructions', { time: DEBTORS_TIME }));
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
