import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module';
import { AdminController } from './admin.controller';
import { OrganizationLogoController } from './organization-logo.controller';
import { OrganizationLogoService } from './organization-logo.service';
import { OrganizationProvisioningService } from './organization-provisioning.service';
import { AdminOrganizationsService } from './organizations.service';
import { RegistrationsController } from './registrations.controller';
import { RegistrationsService } from './registrations.service';

@Module({
  // ChatModule is where the Telegram service lives: a website sign-up is
  // announced in the leads group, like an advert lead.
  imports: [ChatModule],
  controllers: [AdminController, RegistrationsController, OrganizationLogoController],
  providers: [RegistrationsService, AdminOrganizationsService, OrganizationLogoService, OrganizationProvisioningService],
  // The CRM creates an organization straight from a lead, the same way approval does.
  exports: [RegistrationsService, AdminOrganizationsService, OrganizationProvisioningService],
})
export class AdminModule {}
