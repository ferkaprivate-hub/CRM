import { Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import type { AuthenticatedPrincipal } from '../auth/jwt.types';
import { NotificationsService } from './notifications.service';
import { AnyActor, AnyUser } from '../../common/decorators/access.decorator';

@AnyUser()
@AnyActor()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  @Get()
  list(@CurrentUser() me: AuthenticatedPrincipal, @Query() query: PaginationQueryDto) {
    return this.service.list(me.actorType, me.id, query.page, query.pageSize);
  }

  @Post('read-all')
  @HttpCode(HttpStatus.OK)
  async markAllRead(@CurrentUser() me: AuthenticatedPrincipal) {
    return { updated: await this.service.markAllRead(me.actorType, me.id) };
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  async markRead(@CurrentUser() me: AuthenticatedPrincipal, @Param('id', ParseUUIDPipe) id: string) {
    await this.service.markRead(me.actorType, me.id, id);
  }
}
