import { Module } from '@nestjs/common';
import { AdminRolesService } from './admin-roles.service';
import { AdminRolesController, RolesController } from './roles.controller';
import { RolesService } from './roles.service';

@Module({
  controllers: [RolesController, AdminRolesController],
  providers: [RolesService, AdminRolesService],
  exports: [AdminRolesService],
})
export class RolesModule {}
