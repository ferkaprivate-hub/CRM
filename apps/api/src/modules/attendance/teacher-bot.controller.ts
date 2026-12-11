import { Controller, Delete, Get, Post } from '@nestjs/common';
import type { DirectorBotCodeDto, TeacherBotDto } from '@edu/contracts';
import { CentreOnly, Permission } from '../../common/decorators/access.decorator';
import { TeacherBotService } from './teacher-bot.service';

/**
 * A course centre teacher's own Telegram link for the attendance reminders,
 * in their profile window (the owner's decisions of 2026-12-12): a one-time
 * code, and unlinking. Teacher accounts only (`users.role === 'teacher'` with
 * a teacher record), which the service checks; the director's link is
 * `/debtors-bot`.
 */
@Controller('my-telegram')
@CentreOnly()
@Permission('myLessons.view')
export class TeacherBotController {
  constructor(private readonly service: TeacherBotService) {}

  @Get()
  status(): Promise<TeacherBotDto> {
    return this.service.status();
  }

  @Post('code')
  code(): Promise<DirectorBotCodeDto> {
    return this.service.newCode();
  }

  @Delete('link')
  disconnect(): Promise<TeacherBotDto> {
    return this.service.disconnect();
  }
}
