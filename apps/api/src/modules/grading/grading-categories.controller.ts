import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import type { GradingCategoryDto } from '@edu/contracts';
import { AuditLog } from '../../common/audit/audit.decorator';
import { CentreOnly, Permission } from '../../common/decorators/access.decorator';
import { CreateGradingCategoryDto, UpdateGradingCategoryDto } from './dto/grading.dto';
import { GradingCategoriesService } from './grading-categories.service';

const entry = (verb: string) => (c: GradingCategoryDto) => ({
  entityId: c.id,
  entityName: c.name,
  description: `${verb} the grading category "${c.name}" (up to ${c.maxPoints} points)`,
  metadata: { name: c.name, points: c.maxPoints },
});

/**
 * Settings → Grading categories, at a course centre. Changed with the settings'
 * own permission. Read also by whoever takes attendance, a teacher account
 * included: the attendance window's + menu is this list, and it opens nothing
 * else of Settings.
 */
@CentreOnly()
@Controller('grading-categories')
export class GradingCategoriesController {
  constructor(private readonly service: GradingCategoriesService) {}

  @Get()
  @Permission('settings.view', 'groups.attendance', 'myLessons.attendance')
  list() {
    return this.service.list();
  }

  @Post()
  @Permission('settings.update')
  @AuditLog({ entityType: 'grading_category', action: 'create', describe: entry('Created') })
  create(@Body() dto: CreateGradingCategoryDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  @Permission('settings.update')
  @AuditLog({ entityType: 'grading_category', action: 'update', describe: entry('Updated') })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateGradingCategoryDto) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @Permission('settings.update')
  @AuditLog({ entityType: 'grading_category', action: 'delete', describe: entry('Deleted') })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.remove(id);
  }
}
