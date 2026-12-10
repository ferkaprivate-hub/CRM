import {
  Body, Controller, Get, Headers, HttpCode, HttpStatus, Param, ParseEnumPipe, Post, Put, Req, UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { TELEGRAM_JOBS, type DebtorsBotDto, type TelegramJob } from '@edu/contracts';
import { Public } from '../../../common/decorators/public.decorator';
import { AnyUser } from '../../../common/decorators/access.decorator';
import { requestHost } from '../../../common/http/request-host';
import { PlatformAdminGuard } from '../../../common/guards/platform-admin.guard';
import { ChatService } from '../../chat/chat.service';
import { DEFAULT_DEBTORS_BOT, TelegramBotsService, type TelegramUpdate } from './telegram-bots.service';
import { TelegramService } from './telegram.service';

class UpdateTelegramBotBody {
  /** Write-only. Never returned by any endpoint; empty keeps the token there is. */
  @IsOptional() @IsString() @MaxLength(200) token?: string;
  /** Support and leads: a group's id, a negative number such as -1001234567890. Empty clears it. */
  @IsOptional() @IsString() @MaxLength(50) chatId?: string | null;
}

const JOBS = Object.fromEntries(TELEGRAM_JOBS.map((job) => [job, job])) as Record<TelegramJob, TelegramJob>;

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
  constructor(
    private readonly telegram: TelegramService,
    private readonly bots: TelegramBotsService,
    private readonly chat: ChatService,
  ) {}

  /**
   * Telegram's webhook, one address per bot (`/webhook/<bot id>`), so a bot
   * that does several jobs is handled as each of them. The bare `/webhook` is
   * the address the live-chat bot was registered on before there were slots.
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
   * One update, offered to each job its bot does: the debtors bot first (its
   * director's controls and setup steps), then the Mini App bot's greeting,
   * then live chat. A bot given both the debtors and the Mini App job answers
   * private messages as the debtors bot; its menu button still opens the site.
   */
  private async receive(
    botId: string | null,
    secret: string | undefined,
    update: TelegramUpdate,
    baseUrl: string,
  ): Promise<{ ok: boolean }> {
    const config = await this.telegram.config();
    if (!this.telegram.verifySecret(secret, config.webhookSecret)) return { ok: true };

    const id = botId ?? (config.botToken ? TelegramService.botIdOf(config.botToken) : null);
    const jobs = this.telegram.jobsOf(id, config);

    if (jobs.includes('debtors') && config.debtorsBotToken) {
      if (await this.bots.handleDebtorsUpdate(config.debtorsBotToken, update)) return { ok: true };
    }
    if (jobs.includes('miniapp') && config.miniappBotToken) {
      if (await this.bots.handleMiniAppUpdate(config.miniappBotToken, update, baseUrl)) return { ok: true };
    }
    if (botId !== null && !jobs.includes('support')) return { ok: true };

    const message = update.message ?? update.edited_message;
    if (!message?.text) return { ok: true };

    // The bot may sit in the leads group too. Nothing said there is ever a
    // reply to a customer, whatever it looks like.
    const leadsChat = config.leadsChatId;
    if (leadsChat && message.chat && String(message.chat.id) === leadsChat) return { ok: true };

    const resolved = await this.telegram.resolveInbound({
      text: message.text,
      replyToMessageId: message.reply_to_message?.message_id ?? null,
    });
    if (!resolved) return { ok: true };

    await this.chat.receiveStaffMessage(resolved.threadId, resolved.text, message.message_id);
    return { ok: true };
  }

  // ── The owner's bot slots ─────────────────────────────────────────────
  // No `@PlatformPermissionOf`: an undeclared platform route is the owner's
  // alone, and tokens are not something a role should be able to hand out.

  @UseGuards(PlatformAdminGuard)
  @Get('bots')
  slots(@Req() req: Request) {
    return this.bots.slots(baseUrlOf(req));
  }

  @UseGuards(PlatformAdminGuard)
  @Put('bots/:job')
  save(
    @Param('job', new ParseEnumPipe(JOBS)) job: TelegramJob,
    @Body() body: UpdateTelegramBotBody,
    @Req() req: Request,
  ) {
    return this.bots.save(job, body, baseUrlOf(req));
  }

  @UseGuards(PlatformAdminGuard)
  @Post('bots/:job/test')
  @HttpCode(HttpStatus.OK)
  test(@Param('job', new ParseEnumPipe(JOBS)) job: TelegramJob) {
    return this.telegram.testSend(job);
  }

  /** The debtors bot's @name, for the link on a group's form. Public knowledge. */
  @AnyUser()
  @Get('debtors-bot')
  async debtorsBot(): Promise<DebtorsBotDto> {
    const config = await this.telegram.config();
    const saved = config.debtorsBotToken ? config.debtorsBotUsername : null;
    return { username: saved ?? DEFAULT_DEBTORS_BOT, time: await this.bots.centreTime() };
  }
}
