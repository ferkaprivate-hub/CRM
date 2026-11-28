import { Body, Controller, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import { requestHost } from '../../common/http/request-host';
import { CrmService } from './crm.service';
import { PublicLeadDto } from './dto/crm.dto';

/**
 * Where the advert form lands.
 *
 * Unauthenticated and creating rows, so throttled — but not as hard as
 * registration: a campaign sends many different people to this one address, and
 * people on a mobile network often share an IP, so a tight limit would turn
 * away real customers. The honeypot and the repeat check do the rest.
 *
 * The answer is always the same empty success; see `CrmService.intake`.
 */
@Controller('leads')
export class LeadsPublicController {
  constructor(private readonly crm: CrmService) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 3_600_000 } })
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() dto: PublicLeadDto, @Req() req: Request): Promise<{ ok: true }> {
    await this.crm.intake(dto, requestHost(req));
    return { ok: true };
  }
}
