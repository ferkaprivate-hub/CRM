import { Module } from '@nestjs/common';
import { CoursesModule } from '../courses/courses.module';
import { GradingModule } from '../grading/grading.module';
import { LessonTypesModule } from '../lesson-types/lesson-types.module';
import { CentreGroupDatesService } from './centre-group-dates.service';
import { CourseLessonsService } from './course-lessons.service';
import { LessonCalendarService } from './lesson-calendar.service';
import { ScheduleClashService } from './schedule-clash.service';
import { MyLessonsController, SchedulesController, StudentLessonsController } from './schedules.controller';
import { SchedulesService } from './schedules.service';

@Module({
  imports: [CoursesModule, GradingModule, LessonTypesModule],
  controllers: [SchedulesController, MyLessonsController, StudentLessonsController],
  providers: [LessonCalendarService, ScheduleClashService, SchedulesService, CourseLessonsService, CentreGroupDatesService],
  exports: [LessonCalendarService, ScheduleClashService],
})
export class SchedulesModule {}
