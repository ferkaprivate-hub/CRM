import { Module } from '@nestjs/common';
import { RolesModule } from '../roles/roles.module';
import { TeachersController } from './teachers.controller';
import { TeachersService } from './teachers.service';
import { TeacherAccountsService } from './teacher-accounts.service';

@Module({
  imports: [RolesModule],
  controllers: [TeachersController],
  providers: [TeachersService, TeacherAccountsService],
  exports: [TeachersService],
})
export class TeachersModule {}
