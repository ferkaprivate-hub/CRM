import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AuditLog } from '../../common/audit/audit.decorator';
import { Permission } from '../../common/decorators/access.decorator';
import { toTaskDto } from '../../common/serializers';
import type { Task } from '../../database/entities';
import type { AuthenticatedPrincipal } from '../auth/jwt.types';
import { PaymentStopsReader } from '../payment-stops/payment-stops.reader';
import { CreateTaskDto, TaskQueryDto, UpdateTaskDto } from './dto/task.dto';
import { TasksService } from './tasks.service';

/** A one-line version of the task, for the activity log. */
const summarize = (t: Task) => t.description.replace(/\s+/g, ' ').slice(0, 60);

const describe = (verb: string) => (t: Task) => ({
  entityId: t.id,
  entityName: summarize(t),
  description: `${verb} task “${summarize(t)}” for ${t.assignee?.fullName ?? 'staff'}`,
});

/**
 * Tasks.
 *
 * Creating, rewriting and deleting are `@AdminOnly()` — handing work to
 * somebody is the boss's job. Reading and `PATCH` are open to any staff
 * account, because an assignee has to be able to see their own work and move
 * it along; the service is what limits them to their own rows and to the
 * status field. Teachers are shut out entirely by the guard's default.
 */
@Controller('tasks')
export class TasksController {
  constructor(
    private readonly service: TasksService,
    private readonly stops: PaymentStopsReader,
  ) {}

  private principal(req: Request): AuthenticatedPrincipal {
    return (req as Request & { principal: AuthenticatedPrincipal }).principal;
  }

  @Get()
  @Permission('tasks.view')
  async list(@Query() query: TaskQueryDto, @Req() req: Request) {
    const tasks = await this.service.list(query, this.principal(req));
    const payments = await this.stops.forTasks(tasks);
    return tasks.map((t) => toTaskDto(t, this.service.isOverdue(t), payments.get(t.id)));
  }

  @Post()
  @Permission('tasks.create')
  @AuditLog({ entityType: 'task', action: 'create', describe: describe('Created') })
  async create(@Body() dto: CreateTaskDto, @Req() req: Request) {
    const task = await this.service.create(dto, this.principal(req));
    return toTaskDto(task, this.service.isOverdue(task));
  }

  @Patch(':id')
  @Permission('tasks.view')
  @AuditLog({ entityType: 'task', action: 'update', describe: describe('Updated') })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTaskDto, @Req() req: Request) {
    const task = await this.service.update(id, dto, this.principal(req));
    const payments = await this.stops.forTasks([task]);
    return toTaskDto(task, this.service.isOverdue(task), payments.get(task.id));
  }

  @Delete(':id')
  @Permission('tasks.delete')
  @AuditLog({ entityType: 'task', action: 'delete', describe: describe('Deleted') })
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    const task = await this.service.remove(id);
    return toTaskDto(task, false);
  }
}
