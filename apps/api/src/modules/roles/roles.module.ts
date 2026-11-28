import { Module } from '@nestjs/common';
import { AdminRolesService } from './admin-roles.service';
import { AdminRolesController, RolesController } from './roles.controller';
import { RolesService } from './roles.service';
import { RolePowerService } from './role-power.service';

@Module({
  controllers: [RolesController, AdminRolesController],
  providers: [RolesService, AdminRolesService, RolePowerService],
  exports: [AdminRolesService, RolePowerService],
})
export class RolesModule {}
