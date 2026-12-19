import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module';
import { SchedulesModule } from '../schedules/schedules.module';
import { AttendanceDayService } from './attendance-day.service';
import { AttendanceSweep } from './attendance.sweep';
import { TeacherBotController } from './teacher-bot.controller';
import { TeacherBotService } from './teacher-bot.service';

/**
 * Attendance discipline at course centres (the owner's decisions of
 * 2026-12-12, #15): teachers' Telegram links, reminders, the 21:00 close, the
 * parents' tables and the director's skipped lessons. The lock itself is in
 * `CourseLessonsService`, beside the register it guards.
 */
@Module({
  imports: [ChatModule, SchedulesModule],
  controllers: [TeacherBotController],
  providers: [AttendanceDayService, AttendanceSweep, TeacherBotService],
  exports: [AttendanceDayService, TeacherBotService],
})
export class AttendanceModule {}
