import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module';
import { DebtorsTelegramSweep } from './debtors-telegram.sweep';
import { DebtorsController } from './debtors.controller';
import { DebtorsService } from './debtors.service';

@Module({
  imports: [ChatModule],
  controllers: [DebtorsController],
  providers: [DebtorsService, DebtorsTelegramSweep],
  exports: [DebtorsService, DebtorsTelegramSweep],
})
export class DebtorsModule {}
