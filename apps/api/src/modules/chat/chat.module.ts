import { Module } from '@nestjs/common';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';
import { TelegramController } from '../integrations/telegram/telegram.controller';
import { TelegramService } from '../integrations/telegram/telegram.service';

@Module({
  controllers: [ChatController, TelegramController],
  providers: [ChatService, TelegramService],
  exports: [ChatService, TelegramService],
})
export class ChatModule {}
