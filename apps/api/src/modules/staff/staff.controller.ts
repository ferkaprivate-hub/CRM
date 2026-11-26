import { Permission } from '../../common/decorators/access.decorator';
import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { AuditLog } from '../../common/audit/audit.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import type { UserDto } from '@edu/contracts';
import { toUserDto } from '../../common/serializers';
import { CreateStaffDto, UpdateStaffDto } from './dto/staff.dto';
import { StaffService } from './staff.service';

// Every answer is a UserDto: the raw row carried tokenVersion and the nested
// office, and lacked the roleName the Staff page shows.
type WithPassword = { user: UserDto; tempPassword: string };

@Controller('staff')
export class StaffController {
  constructor(private readonly service: StaffService) {}

  @Get()
  @Permission('staff.view', 'tasks.create', 'tasks.viewAll')
  list(@Query() query: PaginationQueryDto) {
    return this.service.list(query).then((p) => ({ ...p, items: p.items.map(toUserDto) }));
  }

  @Get(':id')
  @Permission('staff.view', 'tasks.create', 'tasks.viewAll')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.findOne(id).then(toUserDto);
  }

  @Post()
  @Permission('staff.create')
  @AuditLog({
    entityType: 'staff',
    action: 'create',
    describe: (r: WithPassword) => ({
      entityId: r.user.id,
      entityName: r.user.fullName,
      description: `Added staff member "${r.user.fullName}"`,
    }),
  })
  create(@Body() dto: CreateStaffDto) {
    return this.service.create(dto).then((r) => ({ user: toUserDto(r.user), tempPassword: r.tempPassword }));
  }

  @Patch(':id')
  @Permission('staff.update')
  @AuditLog({
    entityType: 'staff',
    action: 'update',
    describe: (u: UserDto) => ({
      entityId: u.id,
      entityName: u.fullName,
      description: `Updated staff member "${u.fullName}"`,
    }),
  })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateStaffDto) {
    return this.service.update(id, dto).then(toUserDto);
  }

  @Delete(':id')
  @Permission('staff.delete')
  @AuditLog({
    entityType: 'staff',
    action: 'delete',
    describe: (u: UserDto) => ({
      entityId: u.id,
      entityName: u.fullName,
      description: `Disabled staff member "${u.fullName}"`,
    }),
  })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.remove(id).then(toUserDto);
  }

  @Post(':id/reset-password')
  @Permission('staff.update')
  @AuditLog({
    entityType: 'staff',
    action: 'reset_password',
    describe: (r: WithPassword) => ({
      entityId: r.user.id,
      entityName: r.user.fullName,
      description: `Reset the password for "${r.user.fullName}"`,
    }),
  })
  resetPassword(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.resetPassword(id).then((r) => ({ user: toUserDto(r.user), tempPassword: r.tempPassword }));
  }
}
