import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import type { CentreLessonTypeDto } from '@edu/contracts';
import { AuditLog } from '../../common/audit/audit.decorator';
import { CentreOnly, Permission } from '../../common/decorators/access.decorator';
import { CentreLessonTypeInputDto } from './dto/lesson-type.dto';
import { LessonTypesService } from './lesson-types.service';

const entry = (verb: string) => (type: CentreLessonTypeDto) => ({
  entityId: type.id,
  entityName: type.name,
  description: `${verb} the lesson type "${type.name}"`,
  // With a code, the log names it in the reader's language, as the screens do.
  metadata: { name: type.name, lessonTypeCode: type.code },
});

/**
 * Settings → Lesson types, at a course centre. Changed with the settings' own
 * permission, and read also by whoever takes attendance, a teacher account
 * included: the attendance window offers this list. A school's own types are
 * `school/lesson-types`.
 */
@CentreOnly()
@Controller('lesson-types')
export class LessonTypesController {
  constructor(private readonly service: LessonTypesService) {}

  @Get()
  @Permission('settings.view', 'groups.attendance', 'myLessons.attendance')
  list() {
    return this.service.list();
  }

  @Post()
  @Permission('settings.update')
  @AuditLog({ entityType: 'centre_lesson_type', action: 'create', describe: entry('Added') })
  create(@Body() dto: CentreLessonTypeInputDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  @Permission('settings.update')
  @AuditLog({ entityType: 'centre_lesson_type', action: 'update', describe: entry('Renamed') })
  rename(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CentreLessonTypeInputDto) {
    return this.service.rename(id, dto);
  }

  @Delete(':id')
  @Permission('settings.update')
  @AuditLog({ entityType: 'centre_lesson_type', action: 'delete', describe: entry('Deleted') })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.remove(id);
  }
}
