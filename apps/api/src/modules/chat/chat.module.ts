import { Module } from '@nestjs/common';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';
import { CourseChatsService } from '../integrations/telegram/course-chats.service';
import { TelegramController } from '../integrations/telegram/telegram.controller';
import { TelegramService } from '../integrations/telegram/telegram.service';
import { TelegramBotsService } from '../integrations/telegram/telegram-bots.service';

@Module({
  controllers: [ChatController, TelegramController],
  providers: [ChatService, TelegramService, TelegramBotsService, CourseChatsService],
  exports: [ChatService, TelegramService, TelegramBotsService, CourseChatsService],
})
export class ChatModule {}
