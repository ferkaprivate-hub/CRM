import { Module } from '@nestjs/common';
import { CoursesController } from './courses.controller';
import { CoursesService } from './courses.service';
import { GroupAccessService } from './group-access.service';

@Module({
  controllers: [CoursesController],
  providers: [CoursesService, GroupAccessService],
  exports: [CoursesService, GroupAccessService],
})
export class CoursesModule {}
