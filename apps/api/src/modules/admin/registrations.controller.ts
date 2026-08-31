import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../common/decorators/public.decorator';
import { CreateRegistrationDto } from './dto/registration.dto';
import { RegistrationsService } from './registrations.service';

/**
 * The public sign-up endpoint. Throttled hard: it is unauthenticated and
 * creates rows, so it is the obvious target for someone flooding the admin
 * review queue.
 */
@Controller('registrations')
export class RegistrationsController {
  constructor(private readonly service: RegistrationsService) {}

  @Public()
  @Throttle({ default: { limit: 3, ttl: 3_600_000 } })
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() dto: CreateRegistrationDto) {
    const request = await this.service.create(dto);
    // Only what the submitter needs to see; nothing about review state.
    return { id: request.id, status: request.status, createdAt: request.createdAt };
  }
}
