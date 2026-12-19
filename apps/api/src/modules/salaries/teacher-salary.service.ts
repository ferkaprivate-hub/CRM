import { Injectable } from '@nestjs/common';
import { firstDayOfMonth, monthKeyOf } from '@edu/core';
import type { TeacherSalaryDto } from '@edu/contracts';
import { ClockService } from '../../common/services/clock.service';
import { TenantContext } from '../../common/tenant/tenant-context';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import { SalaryTariff, TeacherSalaryTerm, type Teacher } from '../../database/entities';
import { SalaryAccessService } from './salary-access.service';
import { inForce, SalaryTariffsService } from './salary-tariffs.service';

/**
 * A teacher's tariff, dated by month (`teacher_salary_terms`).
 *
 * A change applies from the organization's current month and never reaches
 * back: the owner's answer to Q1 — even a teacher's first tariff starts in the
 * month it is set.
 */
@Injectable()
export class TeacherSalaryService {
  private readonly terms: TenantRepository<TeacherSalaryTerm>;
  private readonly tariffs: TenantRepository<SalaryTariff>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly clock: ClockService,
    private readonly tenant: TenantContext,
    private readonly access: SalaryAccessService,
    private readonly tariffService: SalaryTariffsService,
  ) {
    this.terms = repos.forEntity(TeacherSalaryTerm);
    this.tariffs = repos.forEntity(SalaryTariff);
  }

  async salaryOf(teacherId: string): Promise<TeacherSalaryDto> {
    const teacher = await this.access.requireTeacher(teacherId);
    return this.toDto(teacher);
  }

  /**
   * Put a teacher on a tariff (or none) from this month. Setting the tariff
   * already in force does nothing; setting it back to last month's removes
   * this month's row. The caller has checked the teacher exists and may be
   * changed.
   */
  async assign(teacher: Teacher, tariffId: string | null): Promise<TeacherSalaryDto> {
    this.access.assertCanWrite();
    if (tariffId !== null) await this.tariffService.require(tariffId);

    const month = this.clock.currentMonthKey();
    const first = firstDayOfMonth(month);
    const rows = await this.terms.find({ where: { teacherId: teacher.id } });
    if ((inForce(rows, month)?.tariffId ?? null) === tariffId) return this.toDto(teacher);

    const thisMonth = rows.find((r) => r.fromMonth === first) ?? null;
    const before = inForce(
      rows.filter((r) => r.fromMonth < first),
      month,
    );
    const actor = this.tenant.actor;
    if (thisMonth) {
      if ((before?.tariffId ?? null) === tariffId) await this.terms.delete(thisMonth.id);
      else await this.terms.update(thisMonth.id, { tariffId, setByType: actor?.type ?? 'user', setById: actor?.id ?? thisMonth.setById });
    } else if (actor) {
      await this.terms.save(
        this.terms.create({ teacherId: teacher.id, fromMonth: first, tariffId, setByType: actor.type, setById: actor.id }),
      );
    }
    return this.toDto(teacher);
  }

  private async toDto(teacher: Teacher): Promise<TeacherSalaryDto> {
    const month = this.clock.currentMonthKey();
    const [rows, tariffs] = await Promise.all([
      this.terms.find({ where: { teacherId: teacher.id }, order: { fromMonth: 'DESC' } }),
      this.tariffs.find({ relations: { rates: true } }),
    ]);
    const byId = new Map(tariffs.map((t) => [t.id, t]));
    const term = inForce(rows, month);
    const tariff = term?.tariffId ? (byId.get(term.tariffId) ?? null) : null;
    const amount = tariff ? this.tariffService.amountIn(tariff, month) : null;
    return {
      teacherId: teacher.id,
      teacherName: `${teacher.firstName} ${teacher.lastName}`.trim(),
      currentMonth: month,
      current:
        term && tariff && amount !== null
          ? { salaryType: tariff.type, tariffId: tariff.id, tariffName: tariff.name, amount, fromMonth: monthKeyOf(term.fromMonth) }
          : null,
      history: rows.map((r) => {
        const t = r.tariffId ? (byId.get(r.tariffId) ?? null) : null;
        return { fromMonth: monthKeyOf(r.fromMonth), salaryType: t?.type ?? null, tariffId: r.tariffId, tariffName: t?.name ?? null };
      }),
    };
  }
}
