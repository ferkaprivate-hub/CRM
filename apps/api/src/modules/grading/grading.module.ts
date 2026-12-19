import { Module } from '@nestjs/common';
import { GradingCategoriesController } from './grading-categories.controller';
import { GradingCategoriesService } from './grading-categories.service';
import { LessonGradesService } from './lesson-grades.service';

@Module({
  controllers: [GradingCategoriesController],
  providers: [GradingCategoriesService, LessonGradesService],
  exports: [LessonGradesService],
})
export class GradingModule {}
