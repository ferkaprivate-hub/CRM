import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { CrmController } from './crm.controller';
import { CrmService } from './crm.service';
import { LeadsPublicController } from './leads-public.controller';
import { TeamService } from './team.service';

@Module({
  // ChatModule is where the Telegram service lives; the leads group uses the
  // same bot.
  imports: [NotificationsModule, ChatModule],
  controllers: [CrmController, LeadsPublicController],
  providers: [CrmService, TeamService],
})
export class CrmModule {}
