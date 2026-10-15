import { Permission, AnyUser } from '../../common/decorators/access.decorator';
import { Body, Controller, Get, Patch } from '@nestjs/common';
import { AuditLog } from '../../common/audit/audit.decorator';
import type { Settings } from '../../database/entities';
import { UpdateSettingsDto } from './dto/settings.dto';
import { SettingsService } from './settings.service';

@Controller('settings')
export class SettingsController {
  constructor(private readonly service: SettingsService) {}

  @Get()
  @AnyUser()
  get() {
    return this.service.getOrCreate();
  }

  @Patch()
  @Permission('settings.update')
  @AuditLog({
    entityType: 'settings',
    action: 'update',
    describe: (s: Settings) => ({
      entityId: s.id,
      entityName: 'Settings',
      description: 'Updated organization settings',
    }),
  })
  update(@Body() dto: UpdateSettingsDto) {
    return this.service.update(dto);
  }
}
