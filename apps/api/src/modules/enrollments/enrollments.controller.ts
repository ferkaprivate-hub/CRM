import { Permission } from '../../common/decorators/access.decorator';
import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { AuditLog } from '../../common/audit/audit.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedPrincipal } from '../auth/jwt.types';
import { toEnrollmentDto } from '../../common/serializers';
import type { EnrollmentDto, Paginated } from '@edu/contracts';
import type { Enrollment } from '../../database/entities';
import { PaymentStopsReader } from '../payment-stops/payment-stops.reader';
import { seesMoney } from '../payment-stops/sees-money';
import { CreateEnrollmentDto, UpdateEnrollmentDto } from './dto/enrollment.dto';
import { EnrollmentListQueryDto } from './dto/enrollment-query.dto';
import { EnrollmentsService } from './enrollments.service';

const name = (e: EnrollmentDto) =>
  e.studentName && e.courseName ? `${e.studentName} → ${e.courseName}` : e.id;

const describe = (verb: string) => (e: EnrollmentDto) => ({
  entityId: e.id,
  entityName: name(e),
  description: `${verb} enrollment ${name(e)}`,
});

@Controller('enrollments')
export class EnrollmentsController {
  constructor(
    private readonly service: EnrollmentsService,
    private readonly stops: PaymentStopsReader,
  ) {}

  @Get()
  @Permission('groups.view', 'students.view', 'payments.view')
  async list(
    @Query() query: EnrollmentListQueryDto,
    @CurrentUser() who: AuthenticatedPrincipal,
  ): Promise<Paginated<EnrollmentDto>> {
    const page = await this.service.list(query);
    return { ...page, items: await this.withStops(page.items, who) };
  }

  @Get(':id')
  @Permission('groups.view', 'students.view', 'payments.view')
  async findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() who: AuthenticatedPrincipal) {
    const [enrollment] = await this.withStops([await this.service.findOne(id)], who);
    return enrollment;
  }

  /** Everyone who may open a group sees who is stopped; the sum only those who may see money. */
  private async withStops(enrollments: Enrollment[], who: AuthenticatedPrincipal): Promise<EnrollmentDto[]> {
    const stops = await this.stops.forEnrollments(enrollments, seesMoney(who));
    return enrollments.map((e) => ({ ...toEnrollmentDto(e), paymentStop: stops.get(e.id) ?? null }));
  }

  @Post()
  @Permission('groups.enroll')
  @AuditLog({ entityType: 'enrollment', action: 'create', describe: describe('Created') })
  async create(@Body() dto: CreateEnrollmentDto, @CurrentUser() who: AuthenticatedPrincipal) {
    return toEnrollmentDto(await this.service.create(dto, who.grants));
  }

  @Patch(':id')
  @Permission('groups.enroll')
  @AuditLog({ entityType: 'enrollment', action: 'update', describe: describe('Updated') })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateEnrollmentDto) {
    return toEnrollmentDto(await this.service.update(id, dto));
  }

  @Delete(':id')
  @Permission('groups.enroll')
  @AuditLog({ entityType: 'enrollment', action: 'delete', describe: describe('Deleted') })
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    return toEnrollmentDto(await this.service.remove(id));
  }
}
