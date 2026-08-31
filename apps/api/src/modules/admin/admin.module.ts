import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { AdminOrganizationsService } from './organizations.service';
import { RegistrationsController } from './registrations.controller';
import { RegistrationsService } from './registrations.service';

@Module({
  controllers: [AdminController, RegistrationsController],
  providers: [RegistrationsService, AdminOrganizationsService],
  exports: [RegistrationsService, AdminOrganizationsService],
})
export class AdminModule {}
