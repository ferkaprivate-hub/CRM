import { Module } from '@nestjs/common';
import { SchedulesModule } from '../schedules/schedules.module';
import { EnrollmentsController } from './enrollments.controller';
import { EnrollmentsService } from './enrollments.service';
import { MoveStudentController } from './move-student.controller';
import { MoveStudentService } from './move-student.service';

@Module({
  imports: [SchedulesModule],
  controllers: [EnrollmentsController, MoveStudentController],
  providers: [EnrollmentsService, MoveStudentService],
  exports: [EnrollmentsService],
})
export class EnrollmentsModule {}
