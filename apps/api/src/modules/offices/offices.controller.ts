import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { AuditLog } from '../../common/audit/audit.decorator';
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
  list(@Query() query: PaginationQueryDto) {
    return this.service.list(query);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.findOne(id);
  }

  @Post()
  @AuditLog({ entityType: 'office', action: 'create', describe: describe('Created') })
  create(@Body() dto: CreateOfficeDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  @AuditLog({ entityType: 'office', action: 'update', describe: describe('Updated') })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateOfficeDto) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @AuditLog({ entityType: 'office', action: 'delete', describe: describe('Deleted') })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.remove(id);
  }
}
