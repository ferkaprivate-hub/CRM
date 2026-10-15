import {
  Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, UseGuards,
} from '@nestjs/common';
import { DirectorOnly, Permission, PlatformPermissionOf } from '../../common/decorators/access.decorator';
import { PlatformAdminGuard } from '../../common/guards/platform-admin.guard';
import { AdminRolesService } from './admin-roles.service';
import { AssignRoleDto, RoleBodyDto, UpdateRoleBodyDto } from './dto/roles.dto';
import { RolesService } from './roles.service';

/**
 * An organization's roles. Shaping them is the director's alone; reading the
 * list is also open to whoever picks a role for a new staff member or a new
 * teacher sign-in, because those forms need it.
 */
@Controller('roles')
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  @Get()
  @Permission('staff.create', 'staff.update', 'teachers.accounts')
  list() {
    return this.roles.list();
  }

  // Declared before `:id` routes so "people" is never read as an id.
  @Get('people')
  @DirectorOnly()
  people() {
    return this.roles.people();
  }

  @Patch('people/:userId')
  @DirectorOnly()
  assign(@Param('userId', ParseUUIDPipe) userId: string, @Body() dto: AssignRoleDto) {
    return this.roles.assign(userId, dto.roleId);
  }

  @Post()
  @DirectorOnly()
  create(@Body() dto: RoleBodyDto) {
    return this.roles.create(dto);
  }

  @Patch(':id')
  @DirectorOnly()
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRoleBodyDto) {
    return this.roles.update(id, dto);
  }

  @Delete(':id')
  @DirectorOnly()
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.roles.remove(id);
  }
}

/**
 * The platform team's roles. The owner alone shapes them — every write here
 * carries no permission, which `PlatformAdminGuard` reads as owner-only. The
 * list is readable by whoever manages the team, for the role picker.
 */
@UseGuards(PlatformAdminGuard)
@Controller('platform-roles')
export class AdminRolesController {
  constructor(private readonly roles: AdminRolesService) {}

  @Get()
  @PlatformPermissionOf('team.view', 'team.create', 'team.update')
  list() {
    return this.roles.list();
  }

  @Post()
  create(@Body() dto: RoleBodyDto) {
    return this.roles.create(dto);
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRoleBodyDto) {
    return this.roles.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.roles.remove(id);
  }
}
