import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { IsNull } from 'typeorm';
import { firstDayOfMonth, monthKeyOf } from '@edu/core';
import type { SalaryAdjustmentResultDto, SalaryDetailDto } from '@edu/contracts';
import { msg } from '../../common/i18n';
import { TenantContext } from '../../common/tenant/tenant-context';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import { AttendanceCheck, SalaryAdjustment, type Teacher } from '../../database/entities';
import type { CancelSalaryAdjustmentDto, GiveSalaryAdjustmentDto } from './dto/salary.dto';
import { SalariesService } from './salaries.service';
import { SalaryAccessService } from './salary-access.service';

/**
 * KPI and penalties, given by hand for a teacher's month (the owner's decisions
 * of 2026-12-12). A ledger kept as payouts are: never edited or deleted, a
 * mistake is cancelled and given again.
 *
 * Nobody is told: no Telegram message and no notification, and a teacher
 * account is refused here and sees none of it anywhere.
 */
@Injectable()
export class SalaryAdjustmentsService {
  private readonly adjustments: TenantRepository<SalaryAdjustment>;
  private readonly checks: TenantRepository<AttendanceCheck>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly tenant: TenantContext,
    private readonly access: SalaryAccessService,
    private readonly salaries: SalariesService,
  ) {
    this.adjustments = repos.forEntity(SalaryAdjustment);
    this.checks = repos.forEntity(AttendanceCheck);
  }

  /**
   * Give a KPI or a penalty for a month that has started, back to the month the
   * teacher started here. It may take a month below what was already paid, which
   * then shows as overpaid.
   *
   * The teacher's row is locked first, as recording a payout does: both change
   * what is owed. The lock also makes two people giving a penalty for the same
   * skipped lesson take turns, so the second is told it has one; the partial
   * unique index would refuse it all the same.
   */
  async give(teacherId: string, dto: GiveSalaryAdjustmentDto): Promise<SalaryAdjustmentResultDto> {
    this.access.assertCanWrite();
    const month = this.salaries.assertNotFuture(dto.month);
    const reason = dto.reason.trim();
    if (!reason) throw new BadRequestException(msg('salaryAdjustment.reasonRequired'));
    if (dto.skippedLessonId && dto.kind !== 'penalty') {
      throw new BadRequestException(msg('salaryAdjustment.lessonOnlyPenalty'));
    }

    const teacher = await this.salaries.lockTeacher(teacherId);
    const check = dto.skippedLessonId ? await this.skippedLesson(teacher, dto.skippedLessonId) : null;
    if (check) {
      const lessonMonth = monthKeyOf(check.date);
      if (lessonMonth !== month) throw new BadRequestException(msg('salaryAdjustment.lessonMonth', { month: lessonMonth }));
    }
    if (month < (await this.salaries.earliestMonth(teacher.id))) {
      throw new BadRequestException(msg('salaryAdjustment.beforeStart', { month }));
    }

    const actor = this.requireActor();
    const saved = await this.adjustments.save(
      this.adjustments.create({
        teacherId: teacher.id,
        month: firstDayOfMonth(month),
        kind: dto.kind,
        amount: dto.amount,
        reason,
        // The lesson is copied, so the penalty still says what it was for after
        // its group, and the skip with it, is deleted.
        checkId: check?.id ?? null,
        lessonDate: check?.date ?? null,
        lessonStartTime: check?.startTime ?? null,
        lessonEndTime: check?.endTime ?? null,
        lessonCourseName: check ? (check.course?.name ?? '') : null,
        givenByType: actor.type,
        givenById: actor.id,
        cancelledAt: null,
        cancelledByType: null,
        cancelledById: null,
        cancelReason: null,
      }),
    );
    return this.withAdjustment(await this.salaries.detail(teacher.id, month), saved.id);
  }

  /** A mistake is cancelled and kept, struck through. Takes the same lock as giving. */
  async cancel(id: string, dto: CancelSalaryAdjustmentDto): Promise<SalaryAdjustmentResultDto> {
    this.access.assertCanWrite();
    const found = await this.adjustments.findOneById(id);
    if (!found) throw new NotFoundException(msg('notFound.salaryAdjustment'));
    const teacher = await this.salaries.lockTeacher(found.teacherId);
    const adjustment = await this.adjustments.findOneById(id);
    if (!adjustment) throw new NotFoundException(msg('notFound.salaryAdjustment'));
    if (adjustment.cancelledAt) throw new ConflictException(msg('salaryAdjustment.cancelled'));

    const actor = this.requireActor();
    await this.adjustments.update(adjustment.id, {
      cancelledAt: new Date(),
      cancelledByType: actor.type,
      cancelledById: actor.id,
      cancelReason: dto.reason?.trim() || null,
    });
    return this.withAdjustment(await this.salaries.detail(teacher.id, monthKeyOf(adjustment.month)), adjustment.id);
  }

  /**
   * A lesson this teacher skipped: the row its day's 21:00 close wrote, under
   * whoever was to take the register then, so a substitute's skip is theirs and
   * not the group's own teacher's. Anyone else's answers *not found*.
   */
  private async skippedLesson(teacher: Teacher, id: string): Promise<AttendanceCheck> {
    const check = await this.checks.findOne({
      where: { id, teacherId: teacher.id, onTime: false },
      relations: { course: true },
    });
    if (!check) throw new NotFoundException(msg('notFound.skippedLesson'));
    if (await this.adjustments.exists({ checkId: id, cancelledAt: IsNull() })) {
      throw new ConflictException(msg('salaryAdjustment.lessonHasPenalty'));
    }
    return check;
  }

  private requireActor(): { type: 'user' | 'admin'; id: string } {
    const actor = this.tenant.actor;
    if (!actor) throw new Error('A salary write ran without an actor.');
    return actor;
  }

  private withAdjustment(detail: SalaryDetailDto, id: string): SalaryAdjustmentResultDto {
    const adjustment = detail.adjustments.find((a) => a.id === id);
    if (!adjustment) throw new NotFoundException(msg('notFound.salaryAdjustment'));
    return { ...detail, adjustment };
  }
}
