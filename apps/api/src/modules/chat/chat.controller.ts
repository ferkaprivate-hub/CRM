import { Body, Controller, Get, Headers, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import type { Request } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import type { AuthenticatedPrincipal } from '../auth/jwt.types';
import { ChatService } from './chat.service';
import { TeacherAccess } from '../../common/decorators/access.decorator';

class OpenThreadDto {
  @IsOptional() @IsString() @MaxLength(64) visitorId?: string;
  @IsOptional() @IsString() @MaxLength(200) visitorName?: string;
  @IsOptional() @IsString() @MaxLength(20) visitorPhone?: string;
  @IsOptional() @IsString() @MaxLength(100) userRole?: string;
}

class SendMessageDto {
  @IsString() @MinLength(1) @MaxLength(4000)
  text: string;
}

/**
 * Public so a signed-out visitor can start a conversation. Authenticated
 * callers are still identified — the guard populates `principal` when a valid
 * cookie is present — so ownership checks still apply to them.
 */
@TeacherAccess()
@Controller('chat')
export class ChatController {
  constructor(private readonly service: ChatService) {}

  private caller(req: Request & { principal?: AuthenticatedPrincipal }) {
    const p = req.principal;
    return {
      actorType: p?.actorType ?? null,
      actorId: p?.id ?? null,
      organizationId: p?.organizationId ?? null,
      adminRole: p?.adminRole ?? null,
    };
  }

  @Public()
  @Post('threads')
  openThread(@Req() req: Request, @Body() dto: OpenThreadDto) {
    return this.service.openThread(this.caller(req), dto);
  }

  /**
   * The conversation this caller already has, if any.
   *
   * The widget used to remember its thread id in `localStorage` alone, so the
   * same person on a second device — or after clearing site data — saw an
   * empty chat while their conversation sat on the server.
   */
  @Public()
  @Get('threads/mine')
  async mine(@Req() req: Request, @Headers('x-visitor-id') visitorId?: string) {
    return (await this.service.findOpenThread(this.caller(req), visitorId)) ?? null;
  }

  @Public()
  @Get('threads/:id/messages')
  messages(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    // An anonymous visitor proves ownership with the browser id the thread was
    // opened under; a signed-in caller is identified by their cookie instead.
    @Headers('x-visitor-id') visitorId?: string,
  ) {
    return this.service.messagesFor(id, this.caller(req), visitorId);
  }

  @Public()
  @Post('threads/:id/messages')
  send(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendMessageDto,
    @Headers('x-visitor-id') visitorId?: string,
  ) {
    return this.service.sendVisitorMessage(id, dto.text, this.caller(req), visitorId);
  }
}
