import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module';
import { DebtorsBotController } from './debtors-bot.controller';
import { DebtorsBotDirectorService } from './debtors-bot-director.service';
import { DebtorsTelegramSweep } from './debtors-telegram.sweep';
import { DebtorsController } from './debtors.controller';
import { DebtorsService } from './debtors.service';

@Module({
  imports: [ChatModule],
  controllers: [DebtorsController, DebtorsBotController],
  providers: [DebtorsService, DebtorsTelegramSweep, DebtorsBotDirectorService],
  exports: [DebtorsService, DebtorsTelegramSweep],
})
export class DebtorsModule {}
