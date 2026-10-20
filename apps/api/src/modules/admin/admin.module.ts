import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { OrganizationLogoController } from './organization-logo.controller';
import { OrganizationLogoService } from './organization-logo.service';
import { OrganizationProvisioningService } from './organization-provisioning.service';
import { AdminOrganizationsService } from './organizations.service';
import { RegistrationsController } from './registrations.controller';
import { RegistrationsService } from './registrations.service';

@Module({
  controllers: [AdminController, RegistrationsController, OrganizationLogoController],
  providers: [RegistrationsService, AdminOrganizationsService, OrganizationLogoService, OrganizationProvisioningService],
  // The CRM creates an organization straight from a lead, the same way approval does.
  exports: [RegistrationsService, AdminOrganizationsService, OrganizationProvisioningService],
})
export class AdminModule {}
