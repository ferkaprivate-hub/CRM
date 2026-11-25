import { BadRequestException, Injectable } from '@nestjs/common';
import { isLanguage } from '@edu/contracts';
import type {
  TelegramBotSaveResultDto,
  TelegramBotSlotDto,
  TelegramBotsDto,
  TelegramJob,
  TelegramWebhookDto,
} from '@edu/contracts';
import { msg, translate } from '../../../common/i18n';
import type { TelegramSettings } from '../../../database/entities';
import { type InlineKeyboard, type TelegramConfig, TelegramService, WEBHOOK_PATH } from './telegram.service';

/** When the debtors bot posts each group's list, in the organization's time zone. */
export const DEBTORS_TIME = '10:00';

/**
 * The debtors bot the owner named, @eduwayerpbot. A group form links to it even
 * before its token is saved on a server, so the button is always there; a bot
 * saved in the slot takes its place.
 */
export const DEFAULT_DEBTORS_BOT = 'eduwayerpbot';

const TOKEN_FIELD = { support: 'botToken', leads: 'leadsBotToken', debtors: 'debtorsBotToken' } as const;
const NAME_FIELD = {
  support: 'supportBotUsername',
  leads: 'leadsBotUsername',
  debtors: 'debtorsBotUsername',
} as const;
const CHAT_PATTERN = /^-?\d{5,20}$/;

const LANGUAGE_PICKER: InlineKeyboard = {
  inline_keyboard: [
    [
      { text: 'O‘zbekcha', callback_data: 'lang:uz' },
      { text: 'Русский', callback_data: 'lang:ru' },
      { text: 'English', callback_data: 'lang:en' },
    ],
  ],
};

/** The parts of a Telegram update this handles. */
export interface TelegramUpdate {
  message?: { message_id: number; chat?: { id: number; type?: string }; text?: string; reply_to_message?: { message_id: number } };
  edited_message?: TelegramUpdate['message'];
  callback_query?: { id: string; data?: string; message?: { chat?: { id: number } } };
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
@Injectable()
export class TelegramBotsService {
  constructor(private readonly telegram: TelegramService) {}

  async slots(baseUrl: string): Promise<TelegramBotsDto> {
    const config = await this.telegram.config();
    const slots = await Promise.all((['support', 'leads', 'debtors'] as const).map((job) => this.slot(job, config, baseUrl)));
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
    };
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

    if (job !== 'debtors' && dto.chatId !== undefined) {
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
      // Leads only posts; the other two answer people, so Telegram must know
      // where to send what is said to them.
      if (job !== 'leads') {
        const r = await this.telegram.connect(token, baseUrl);
        connected = { ok: r.ok, description: r.description };
      }
    }

    if (Object.keys(patch).length) await this.telegram.saveConfig(patch);
    const config = await this.telegram.config();
    return { slot: await this.slot(job, config, baseUrl), connected };
  }

  /**
   * What the debtors bot does with an update, if it is one for it: anything
   * said to it in a private chat gets the language buttons, and a button
   * pressed gets the setup steps in that language. In groups it says nothing;
   * it is only there to post the morning's list. True when handled.
   */
  async handleDebtorsUpdate(token: string, update: TelegramUpdate): Promise<boolean> {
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
