import { Permission } from '../../common/decorators/access.decorator';
import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { AuditLog } from '../../common/audit/audit.decorator';
import { mapPage, toExpenseDto } from '../../common/serializers';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import type { Expense } from '../../database/entities';
import { CreateExpenseDto, UpdateExpenseDto } from './dto/expense.dto';
import { ExpensesService } from './expenses.service';

const describe = (verb: string) => (e: Expense) => ({
  entityId: e.id,
  entityName: e.description.slice(0, 100),
  description: `${verb} ${e.category} expense "${e.description.slice(0, 60)}"`,
});

@Controller('expenses')
export class ExpensesController {
  constructor(private readonly service: ExpensesService) {}

  @Get()
  @Permission('expenses.view')
  async list(@Query() query: PaginationQueryDto) {
    return mapPage(await this.service.list(query), toExpenseDto);
  }

  @Get(':id')
  @Permission('expenses.view')
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    return toExpenseDto(await this.service.findOne(id));
  }

  @Post()
  @Permission('expenses.create')
  @AuditLog({ entityType: 'expense', action: 'create', describe: describe('Created') })
  async create(@Body() dto: CreateExpenseDto) {
    return toExpenseDto(await this.service.create(dto));
  }

  @Patch(':id')
  @Permission('expenses.update')
  @AuditLog({ entityType: 'expense', action: 'update', describe: describe('Updated') })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateExpenseDto) {
    return toExpenseDto(await this.service.update(id, dto));
  }

  @Delete(':id')
  @Permission('expenses.delete')
  @AuditLog({ entityType: 'expense', action: 'delete', describe: describe('Deleted') })
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    return toExpenseDto(await this.service.remove(id));
  }
}
