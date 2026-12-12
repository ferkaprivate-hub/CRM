import {
  Body, Controller, Delete, Get, Headers, HttpCode, HttpStatus, Logger, Param, ParseEnumPipe, Post, Put, Req, UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import {
  TELEGRAM_FUNCTIONS,
  TELEGRAM_GROUP_FUNCTIONS,
  type AddTelegramBotDto,
  type DebtorsBotDto,
  type TelegramBotAddedDto,
  type TelegramBotsDto,
  type TelegramConfirmation,
  type TelegramFunction,
  type TelegramGroupFunction,
  type TelegramSwitchResultDto,
  type TelegramTestResultDto,
  type UpdateTelegramFunctionDto,
  type UpdateTelegramGroupDto,
} from '@edu/contracts';
import { Public } from '../../../common/decorators/public.decorator';
import { AnyUser } from '../../../common/decorators/access.decorator';
import { requestHost } from '../../../common/http/request-host';
import { PlatformAdminGuard } from '../../../common/guards/platform-admin.guard';
import { ChatService } from '../../chat/chat.service';
import { DEFAULT_DEBTORS_BOT, TelegramBotsService, type TelegramUpdate } from './telegram-bots.service';
import { TelegramService } from './telegram.service';

const CONFIRMATIONS: TelegramConfirmation[] = ['move', 'reconnect', 'webhook', 'menuButton'];

class AddTelegramBotBody implements AddTelegramBotDto {
  /** Write-only. Never returned by any endpoint. */
  @IsString() @MaxLength(200) token: string;
}

class ConnectTelegramBotBody {
  /** What the owner has said yes to: taking the bot's messages or menu button from another site. */
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsIn(CONFIRMATIONS, { each: true }) confirmed?: TelegramConfirmation[];
}

class UpdateTelegramFunctionBody extends ConnectTelegramBotBody implements UpdateTelegramFunctionDto {
  @IsBoolean() on: boolean;
}

class UpdateTelegramGroupBody implements UpdateTelegramGroupDto {
  /** A group's id, a negative number such as -1001234567890. Empty clears it. */
  @IsOptional() @IsString() @MaxLength(50) chatId: string | null;
}

const enumOf = <T extends string>(values: readonly T[]) => Object.fromEntries(values.map((v) => [v, v])) as Record<T, T>;

/**
 * This server's own address, as the browser reached it: the address Telegram
 * is told to deliver to. Caddy passes the Host header and the scheme through.
 */
function baseUrlOf(req: Request): string {
  const proto = String(req.headers['x-forwarded-proto'] ?? req.protocol).split(',')[0].trim();
  return `${proto}://${requestHost(req)}`;
}

@Controller('integrations/telegram')
export class TelegramController {
  private readonly logger = new Logger(TelegramController.name);

  constructor(
    private readonly telegram: TelegramService,
    private readonly bots: TelegramBotsService,
    private readonly chat: ChatService,
  ) {}

  /**
   * Telegram's webhook, one address per bot (`/webhook/<bot id>`), so a bot
   * that does several things is handled as each of them. The bare `/webhook` is
   * the address the live-chat bot was registered on before there were several.
   *
   * Public by necessity, so the shared secret is the only thing standing
   * between the internet and the ability to inject fabricated staff replies
   * into any customer's conversation. The old function checked nothing at all.
   *
   * Always answers 200: Telegram retries and eventually disables a webhook that
   * returns errors, and a malformed update is not worth losing the integration
   * over. Rejections are logged, not surfaced.
   */
  @Public()
  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  legacyWebhook(
    @Headers('x-telegram-bot-api-secret-token') secret: string | undefined,
    @Body() update: TelegramUpdate,
    @Req() req: Request,
  ): Promise<{ ok: boolean }> {
    return this.receive(null, secret, update, baseUrlOf(req));
  }

  @Public()
  @Post('webhook/:botId')
  @HttpCode(HttpStatus.OK)
  webhook(
    @Param('botId') botId: string,
    @Headers('x-telegram-bot-api-secret-token') secret: string | undefined,
    @Body() update: TelegramUpdate,
    @Req() req: Request,
  ): Promise<{ ok: boolean }> {
    return this.receive(botId, secret, update, baseUrlOf(req));
  }

  /**
   * One update, offered to each thing its bot does: the centres' bots first
   * (debtors and attendance: the director's and teachers' controls and the
   * setup steps), then the Mini App bot's greeting, then live chat. A bot given
   * both debtors and the Mini App answers private messages as the debtors bot;
   * its menu button still opens the site.
   */
  private async receive(
    botId: string | null,
    secret: string | undefined,
    update: TelegramUpdate,
    baseUrl: string,
  ): Promise<{ ok: boolean }> {
    const config = await this.telegram.config();
    if (!this.telegram.verifySecret(secret, config.webhookSecret)) return { ok: true };

    const telegramId = botId ?? config.on.support?.telegramId ?? null;
    const functions = this.telegram.functionsOfTelegramId(config, telegramId);

    const centres = functions.includes('debtors') ? config.on.debtors : functions.includes('attendance') ? config.on.attendance : undefined;
    if (centres) {
      const bot = { token: centres.token, telegramId: centres.telegramId, functions };
      if (await this.bots.handleCentreUpdate(bot, update)) return { ok: true };
    }
    if (functions.includes('miniapp') && config.on.miniapp) {
      if (await this.bots.handleMiniAppUpdate(config.on.miniapp.token, update, baseUrl)) return { ok: true };
    }
    if (!functions.includes('support')) return { ok: true };

    const message = update.message ?? update.edited_message;
    if (!message?.chat || !telegramId) return { ok: true };

    // A school reads an answer as EduWay's own words, so only the support
    // group may give one. The bot can be added to any other chat, or written
    // to privately, by anybody.
    const chatId = String(message.chat.id);
    if (chatId !== config.groupChatId) {
      if (message.text && (message.reply_to_message || /^\/reply\b/.test(message.text))) {
        this.logger.warn(`Reply in chat ${chatId} ignored: the support group is ${config.groupChatId ?? 'not set'}`);
      }
      return { ok: true };
    }
    if (message.migrate_to_chat_id) {
      await this.telegram.followSupportGroup(chatId, String(message.migrate_to_chat_id));
      return { ok: true };
    }
    if (!message.text) return { ok: true };

    const source = TelegramService.sourceOf(telegramId, chatId);
    const to = await this.telegram.resolveInbound({
      text: message.text,
      replyToMessageId: message.reply_to_message?.message_id ?? null,
      source,
    });
    await this.chat.receiveStaffMessage({
      messageId: message.message_id,
      source,
      text: message.text,
      to,
      edited: !update.message,
    });
    return { ok: true };
  }

  // ── The owner's bots ──────────────────────────────────────────────────
  // No `@PlatformPermissionOf`: an undeclared platform route is the owner's
  // alone, and tokens are not something a role should be able to hand out.
  // No response carries a token.

  @UseGuards(PlatformAdminGuard)
  @Get('bots')
  page(@Req() req: Request): Promise<TelegramBotsDto> {
    return this.bots.page(baseUrlOf(req));
  }

  @UseGuards(PlatformAdminGuard)
  @Post('bots')
  add(@Body() body: AddTelegramBotBody): Promise<TelegramBotAddedDto> {
    return this.bots.add(body.token);
  }

  @UseGuards(PlatformAdminGuard)
  @Delete('bots/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string, @Req() req: Request): Promise<void> {
    return this.bots.remove(id, baseUrlOf(req));
  }

  @UseGuards(PlatformAdminGuard)
  @Post('bots/:id/test')
  @HttpCode(HttpStatus.OK)
  test(@Param('id') id: string): Promise<TelegramTestResultDto> {
    return this.bots.test(id);
  }

  /** Point the bot's messages (and the Mini App's button) at the site the owner is on. */
  @UseGuards(PlatformAdminGuard)
  @Post('bots/:id/connect')
  @HttpCode(HttpStatus.OK)
  connect(@Param('id') id: string, @Body() body: ConnectTelegramBotBody, @Req() req: Request): Promise<TelegramSwitchResultDto> {
    return this.bots.connect(id, body.confirmed ?? [], baseUrlOf(req));
  }

  /** Switch a function on for this bot, leaving whichever bot it was on, or off. */
  @UseGuards(PlatformAdminGuard)
  @Put('bots/:id/functions/:function')
  setFunction(
    @Param('id') id: string,
    @Param('function', new ParseEnumPipe(enumOf(TELEGRAM_FUNCTIONS))) fn: TelegramFunction,
    @Body() body: UpdateTelegramFunctionBody,
    @Req() req: Request,
  ): Promise<TelegramSwitchResultDto> {
    return this.bots.setFunction(id, fn, body.on, body.confirmed ?? [], baseUrlOf(req));
  }

  /** The group live chat or leads post to, whichever bot does it. */
  @UseGuards(PlatformAdminGuard)
  @Put('functions/:function/group')
  @HttpCode(HttpStatus.NO_CONTENT)
  setGroup(
    @Param('function', new ParseEnumPipe(enumOf(TELEGRAM_GROUP_FUNCTIONS))) fn: TelegramGroupFunction,
    @Body() body: UpdateTelegramGroupBody,
  ): Promise<void> {
    return this.bots.setGroup(fn, body.chatId ?? null);
  }

  /** The centres' bots' @names, for the links on a group's form. Public knowledge. */
  @AnyUser()
  @Get('debtors-bot')
  async debtorsBot(): Promise<DebtorsBotDto> {
    const [{ debtors, attendance }, time] = await Promise.all([this.bots.centreBots(), this.bots.centreTime()]);
    return { username: debtors?.username ?? DEFAULT_DEBTORS_BOT, attendanceUsername: attendance?.username ?? null, time };
  }
}
