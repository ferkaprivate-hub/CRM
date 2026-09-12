import { Module } from '@nestjs/common';
import { AcademicYearsService } from './academic-years.service';
import { ClassesService } from './classes.service';
import { CurriculumService } from './curriculum.service';
import { GradesService } from './grades.service';
import { ScheduleService } from './schedule.service';
import { SchoolAccessService } from './school-access.service';
import { SchoolConfigService } from './school-config.service';
import {
  CurriculumController,
  GradesController,
  ScheduleController,
  SchoolClassesController,
  SchoolSetupController,
  TranscriptsController,
} from './school.controller';
import { StudentRecordsService } from './student-records.service';
import { TeacherHomeService } from './teacher-home.service';
import { TranscriptsService } from './transcripts.service';

/** Private-school academic records. Every route is `@SchoolOnly()`. */
@Module({
  controllers: [
    SchoolSetupController,
    SchoolClassesController,
    CurriculumController,
    ScheduleController,
    GradesController,
    TranscriptsController,
  ],
  providers: [
    SchoolAccessService,
    AcademicYearsService,
    SchoolConfigService,
    ClassesService,
    CurriculumService,
    ScheduleService,
    GradesService,
    StudentRecordsService,
    TranscriptsService,
    TeacherHomeService,
  ],
})
export class SchoolModule {}
