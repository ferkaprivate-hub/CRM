import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { OrganizationLogoController } from './organization-logo.controller';
import { OrganizationLogoService } from './organization-logo.service';
import { AdminOrganizationsService } from './organizations.service';
import { RegistrationsController } from './registrations.controller';
import { RegistrationsService } from './registrations.service';

@Module({
  controllers: [AdminController, RegistrationsController, OrganizationLogoController],
  providers: [RegistrationsService, AdminOrganizationsService, OrganizationLogoService],
  exports: [RegistrationsService, AdminOrganizationsService],
})
export class AdminModule {}
