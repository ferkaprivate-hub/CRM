import { Body, Controller, Delete, Get, Patch, Post } from '@nestjs/common';
import { IsBoolean, IsOptional, IsString, Matches } from 'class-validator';
import type { DirectorBotCodeDto, DirectorBotDto } from '@edu/contracts';
import { CentreOnly, DirectorOnly } from '../../common/decorators/access.decorator';
import { validationMessage } from '../../common/i18n';
import { DebtorsBotDirectorService } from './debtors-bot-director.service';

class UpdateDirectorBotBody {
  @IsOptional() @IsString() @Matches(/^([01]?\d|2[0-3])[:.][0-5]\d$/, { message: validationMessage('debtorsBot.badTime') })
  time?: string;

  @IsOptional() @IsBoolean()
  auto?: boolean;
}

/**
 * The director's side of the debtors bot, in their profile window: link a
 * Telegram account with a one-time code, see or drop it, and set when the
 * lists go out (the owner's decisions of 2026-11-27). A course centre's
 * director only — the bot speaks for the whole centre.
 */
@Controller('debtors-bot')
@CentreOnly()
@DirectorOnly()
export class DebtorsBotController {
  constructor(private readonly service: DebtorsBotDirectorService) {}

  @Get()
  status(): Promise<DirectorBotDto> {
    return this.service.status();
  }

  @Post('code')
  code(): Promise<DirectorBotCodeDto> {
    return this.service.newCode();
  }

  @Delete('link')
  disconnect(): Promise<DirectorBotDto> {
    return this.service.disconnect();
  }

  @Patch()
  update(@Body() body: UpdateDirectorBotBody): Promise<DirectorBotDto> {
    return this.service.setSchedule(body);
  }
}
