import {
  Body, Controller, Get, Headers, HttpCode, HttpStatus, Patch, Post, UseGuards,
} from '@nestjs/common';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { Public } from '../../../common/decorators/public.decorator';
import { PlatformAdminGuard } from '../../../common/guards/platform-admin.guard';
import { ChatService } from '../../chat/chat.service';
import { TelegramService } from './telegram.service';

class UpdateTelegramDto {
  /** Write-only. Never returned by any endpoint. */
  @IsOptional() @IsString() @MaxLength(200) botToken?: string;
  @IsOptional() @IsString() @MaxLength(50) groupChatId?: string;
  @IsOptional() @IsString() @MaxLength(200) webhookSecret?: string;
  @IsOptional() @IsString() @MaxLength(400) webhookUrl?: string;
}

interface TelegramUpdate {
  message?: { message_id: number; text?: string; reply_to_message?: { message_id: number } };
  edited_message?: { message_id: number; text?: string; reply_to_message?: { message_id: number } };
}

@Controller('integrations/telegram')
export class TelegramController {
  constructor(
    private readonly telegram: TelegramService,
    private readonly chat: ChatService,
  ) {}

  /**
   * Telegram's webhook.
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
  async webhook(
    @Headers('x-telegram-bot-api-secret-token') secret: string | undefined,
    @Body() update: TelegramUpdate,
  ): Promise<{ ok: boolean }> {
    const config = await this.telegram.config();
    if (!this.telegram.verifySecret(secret, config.webhookSecret)) {
      return { ok: true };
    }

    const message = update.message ?? update.edited_message;
    if (!message?.text) return { ok: true };

    const resolved = await this.telegram.resolveInbound({
      text: message.text,
      replyToMessageId: message.reply_to_message?.message_id ?? null,
    });
    if (!resolved) return { ok: true };

    await this.chat.receiveStaffMessage(resolved.threadId, resolved.text, message.message_id);
    return { ok: true };
  }

  /** Status only. The token and secret are never serialized. */
  @UseGuards(PlatformAdminGuard)
  @Get()
  async status() {
    const c = await this.telegram.config();
    return {
      configured: Boolean(c.botToken && c.groupChatId),
      groupChatId: c.groupChatId,
      webhookUrl: c.webhookUrl,
      webhookSecretSet: Boolean(c.webhookSecret),
    };
  }

  @UseGuards(PlatformAdminGuard)
  @Patch()
  async update(@Body() dto: UpdateTelegramDto) {
    await this.telegram.saveConfig(dto);
    return this.status();
  }

  @UseGuards(PlatformAdminGuard)
  @Post('register-webhook')
  async register() {
    const c = await this.telegram.config();
    if (!c.webhookUrl || !c.webhookSecret) {
      return { ok: false, description: 'Set webhookUrl and webhookSecret first.' };
    }
    return this.telegram.registerWebhook(c.webhookUrl, c.webhookSecret);
  }
}
