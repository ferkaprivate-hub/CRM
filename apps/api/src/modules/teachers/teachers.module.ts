import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module';
import { RolesModule } from '../roles/roles.module';
import { SalariesModule } from '../salaries/salaries.module';
import { TeachersController } from './teachers.controller';
import { TeachersService } from './teachers.service';
import { TeacherAccountsService } from './teacher-accounts.service';

@Module({
  imports: [RolesModule, SalariesModule, ChatModule],
  controllers: [TeachersController],
  providers: [TeachersService, TeacherAccountsService],
  exports: [TeachersService],
})
export class TeachersModule {}
