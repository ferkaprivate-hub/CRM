import { Module } from '@nestjs/common';
import { AcademicYearsService } from './academic-years.service';
import { ClassesService } from './classes.service';
import { CurriculumService } from './curriculum.service';
import { GradesService } from './grades.service';
import { LessonSessionsService } from './lesson-sessions.service';
import { ScheduleService } from './schedule.service';
import { SchoolAccessService } from './school-access.service';
import { SchoolConfigService } from './school-config.service';
import { SchoolReportsService } from './school-reports.service';
import { ClockService } from '../../common/services/clock.service';
import {
  CurriculumController,
  GradesController,
  LessonSessionsController,
  ScheduleController,
  SchoolClassesController,
  SchoolReportsController,
  SchoolSetupController,
  TranscriptsController,
} from './school.controller';
import { StudentRecordsService } from './student-records.service';
import { TeacherHomeService } from './teacher-home.service';
import { SchoolWeekController } from './school-week.controller';
import { SchoolWeekService } from './school-week.service';
import { SchoolGroupDatesService } from './school-group-dates.service';
import { TranscriptsService } from './transcripts.service';

/** Private-school academic records. Every route is `@SchoolOnly()`. */
@Module({
  controllers: [
    SchoolSetupController,
    SchoolClassesController,
    CurriculumController,
    ScheduleController,
    GradesController,
    LessonSessionsController,
    SchoolReportsController,
    TranscriptsController,
    SchoolWeekController,
  ],
  providers: [
    ClockService,
    SchoolAccessService,
    AcademicYearsService,
    SchoolConfigService,
    ClassesService,
    CurriculumService,
    ScheduleService,
    GradesService,
    LessonSessionsService,
    SchoolReportsService,
    StudentRecordsService,
    TranscriptsService,
    TeacherHomeService,
    SchoolWeekService,
    SchoolGroupDatesService,
  ],
})
export class SchoolModule {}
