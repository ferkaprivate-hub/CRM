import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { can, type EnrollmentDto, type PaymentStopsSettingsDto } from '@edu/contracts';
import { AuditLog } from '../../common/audit/audit.decorator';
import { CentreOnly, Permission } from '../../common/decorators/access.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { toEnrollmentDto } from '../../common/serializers';
import type { Enrollment } from '../../database/entities';
import type { AuthenticatedPrincipal } from '../auth/jwt.types';
import { dottedDate } from '../schedules/lesson-dates';
import { GiveExtraTimeDto, UpdatePaymentStopsSettingsDto } from './dto/payment-stops.dto';
import { PaymentStopsReader } from './payment-stops.reader';
import { type PaymentStopsChange, PaymentStopsService } from './payment-stops.service';
import { seesMoney } from './sees-money';

/**
 * The two buttons beside a stopped student. They answer with the enrolment as
 * the group's page lists it, and 409 when the student is not stopped any more.
 *
 * Their activity lines hang off the group (`entityType: 'course'`), like
 * attendance and the schedules, so they are on its Activity tab. No sum in
 * them: that tab is open to people who may not see money.
 */
@CentreOnly()
@Controller('enrollments/:id/payment-stop')
export class PaymentStopsController {
  constructor(
    private readonly stops: PaymentStopsService,
    private readonly reader: PaymentStopsReader,
  ) {}

  @Post('continue')
  @Permission('groups.resume')
  @AuditLog({
    entityType: 'course',
    action: 'stop_continue',
    describe: (e: EnrollmentDto) => ({
      entityId: e.courseId,
      entityName: e.courseName,
      description: `Let ${e.studentName} continue in group "${e.courseName}" without paying`,
      metadata: { student: e.studentName },
    }),
  })
  async continueStudies(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() who: AuthenticatedPrincipal,
  ): Promise<EnrollmentDto> {
    return this.answer(await this.stops.continueStudies(id), who);
  }

  @Put('extra-time')
  @Permission('groups.resume')
  @AuditLog({
    entityType: 'course',
    action: 'stop_extra_time',
    describe: (e: EnrollmentDto) => {
      const until = e.paymentStop?.extraUntil ?? '';
      return {
        entityId: e.courseId,
        entityName: e.courseName,
        description: `Gave ${e.studentName} extra time in group "${e.courseName}" until ${until && dottedDate(until)}`,
        metadata: { student: e.studentName, until },
      };
    },
  })
  async giveExtraTime(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: GiveExtraTimeDto,
    @CurrentUser() who: AuthenticatedPrincipal,
  ): Promise<EnrollmentDto> {
    return this.answer(await this.stops.giveExtraTime(id, dto.until), who);
  }

  private async answer(enrollment: Enrollment, who: AuthenticatedPrincipal): Promise<EnrollmentDto> {
    const stops = await this.reader.forEnrollments([enrollment], seesMoney(who));
    return { ...toEnrollmentDto(enrollment), paymentStop: stops.get(enrollment.id) ?? null };
  }
}

/** Settings → Funksiyalar: the switch and who gets the tasks, beside Oylik / Kunlik and under the same permission. */
@CentreOnly()
@Controller('settings/payment-stops')
export class PaymentStopsSettingsController {
  constructor(private readonly stops: PaymentStopsService) {}

  @Get()
  @Permission('settings.view')
  get(@CurrentUser() who: AuthenticatedPrincipal): Promise<PaymentStopsSettingsDto> {
    return this.stops.readSettings(can(who.grants, 'settings.billing'));
  }

  @Put()
  @Permission('settings.billing')
  @AuditLog({
    entityType: 'settings',
    action: 'payment_stops_assignee',
    describe: ({ change }: { change: PaymentStopsChange }) => {
      const person = change.taskOwnerName;
      if (change.switched === null && person === null) return null;
      const tasks = person === null ? [] : [`the tasks go to ${person}`];
      const words = {
        on: ['Turned on stopping students who have not paid'],
        off: [`Turned off stopping students who have not paid; ${change.released} let back`],
        none: ['Stopping students who have not paid'],
      }[change.switched ?? 'none'];
      return {
        action: change.switched === null ? undefined : `payment_stops_${change.switched}`,
        entityId: null,
        entityName: 'Settings',
        description: [...words, ...tasks].join(': '),
        metadata: {
          ...(change.switched === 'off' ? { students: change.released } : {}),
          ...(person === null ? {} : { person }),
        },
      };
    },
  })
  async save(
    @Body() dto: UpdatePaymentStopsSettingsDto,
  ): Promise<PaymentStopsSettingsDto & { change: PaymentStopsChange }> {
    const change = await this.stops.saveSettings(dto);
    return { ...(await this.stops.readSettings(true)), change };
  }
}
