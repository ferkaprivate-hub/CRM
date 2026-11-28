import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { Permission, SchoolOnly } from '../../common/decorators/access.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedPrincipal } from '../auth/jwt.types';
import { GroupWeekQueryDto, StudentWeekQueryDto } from './dto/school.dto';
import { SchoolWeekService } from './school-week.service';

/**
 * A week of lessons on a group's page and a student's. Each answers to the page
 * it is on, so a role that opens Groups need not also open the timetable.
 */
@Controller('school')
@SchoolOnly()
export class SchoolWeekController {
  constructor(private readonly weeks: SchoolWeekService) {}

  @Get('groups/:courseId/now')
  @Permission('groups.view')
  groupNow(@Param('courseId', ParseUUIDPipe) courseId: string, @CurrentUser() who: AuthenticatedPrincipal) {
    return this.weeks.nowForGroup(courseId, who);
  }

  @Get('groups/:courseId/week')
  @Permission('groups.view')
  group(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Query() query: GroupWeekQueryDto,
    @CurrentUser() who: AuthenticatedPrincipal,
  ) {
    return this.weeks.forGroup(courseId, query, who);
  }

  @Get('students/:id/week')
  @Permission('students.view')
  student(@Param('id', ParseUUIDPipe) id: string, @Query() query: StudentWeekQueryDto) {
    return this.weeks.forStudent(id, query);
  }
}
