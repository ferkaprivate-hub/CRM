import { Body, Controller, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import type { MoveStudentPreviewDto, MoveStudentResultDto } from '@edu/contracts';
import { AuditLog } from '../../common/audit/audit.decorator';
import { CentreOnly, Permission } from '../../common/decorators/access.decorator';
import { dottedDate } from '../schedules/lesson-dates';
import { MoveStudentDto } from './dto/move-student.dto';
import { MoveStudentService } from './move-student.service';

/**
 * Moving a student to another group (course centres, work item #23). `:id` is
 * his enrolment in the group he leaves. Whoever may add a student to a group
 * and take one out of it may move one: both are `groups.enroll`.
 *
 * The activity line hangs off the student, and `GET /activity` also shows it
 * on both groups' pages (`fromCourseId`, `toCourseId`). Its sum (`amount`, what
 * moved) is left out for readers who may not see money.
 */
@CentreOnly()
@Controller('enrollments/:id/move')
export class MoveStudentController {
  constructor(private readonly service: MoveStudentService) {}

  /** The sums the window shows; changes nothing. */
  @Post('preview')
  @HttpCode(200)
  @Permission('groups.enroll')
  preview(@Param('id', ParseUUIDPipe) id: string, @Body() dto: MoveStudentDto): Promise<MoveStudentPreviewDto> {
    return this.service.preview(id, dto);
  }

  @Post()
  @Permission('groups.enroll')
  @AuditLog({
    entityType: 'student',
    action: 'move_group',
    describe: (r: MoveStudentResultDto) => ({
      entityId: r.studentId,
      entityName: r.studentName,
      description: `Moved ${r.studentName} from group "${r.fromCourseName}" to "${r.toCourseName}"; last day there ${dottedDate(r.lastDay)}`,
      metadata: {
        from: r.fromCourseName,
        to: r.toCourseName,
        lastDay: r.lastDay,
        amount: r.moving,
        fromCourseId: r.fromCourseId,
        toCourseId: r.toCourseId,
      },
    }),
  })
  move(@Param('id', ParseUUIDPipe) id: string, @Body() dto: MoveStudentDto): Promise<MoveStudentResultDto> {
    return this.service.move(id, dto);
  }
}
