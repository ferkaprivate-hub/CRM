import { Permission, AnyUser } from '../../common/decorators/access.decorator';
import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { AuditLog } from '../../common/audit/audit.decorator';
import { mapPage, toOfficeDto } from '../../common/serializers';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import type { Office } from '../../database/entities';
import { CreateOfficeDto, UpdateOfficeDto } from './dto/office.dto';
import { OfficesService } from './offices.service';

const describe = (verb: string) => (o: Office) => ({
  entityId: o.id,
  entityName: o.name,
  description: `${verb} office "${o.name}"`,
});

@Controller('offices')
export class OfficesController {
  constructor(private readonly service: OfficesService) {}

  @Get()
  @AnyUser()
  async list(@Query() query: PaginationQueryDto) {
    return mapPage(await this.service.list(query), toOfficeDto);
  }

  @Get(':id')
  @AnyUser()
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    return toOfficeDto(await this.service.findOne(id));
  }

  @Post()
  @Permission('settings.update')
  @AuditLog({ entityType: 'office', action: 'create', describe: describe('Created') })
  async create(@Body() dto: CreateOfficeDto) {
    return toOfficeDto(await this.service.create(dto));
  }

  @Patch(':id')
  @Permission('settings.update')
  @AuditLog({ entityType: 'office', action: 'update', describe: describe('Updated') })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateOfficeDto) {
    return toOfficeDto(await this.service.update(id, dto));
  }

  @Delete(':id')
  @Permission('settings.update')
  @AuditLog({ entityType: 'office', action: 'delete', describe: describe('Deleted') })
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    return toOfficeDto(await this.service.remove(id));
  }
}
