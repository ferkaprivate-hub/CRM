import { Module } from '@nestjs/common';
import { LessonTypesController } from './lesson-types.controller';
import { LessonTypesService } from './lesson-types.service';

@Module({
  controllers: [LessonTypesController],
  providers: [LessonTypesService],
  exports: [LessonTypesService],
})
export class LessonTypesModule {}
