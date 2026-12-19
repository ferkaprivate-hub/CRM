import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { IsNull } from 'typeorm';
import { firstDayOfMonth, monthKeyOf } from '@edu/core';
import type { CreateSalaryTariffInput, DeleteSalaryTariffResultDto, MonthKey, SalaryTariffDto, UpdateSalaryTariffInput } from '@edu/contracts';
import type { SalaryTariffRow } from '@edu/finance';
import { msg } from '../../common/i18n';
import { ClockService } from '../../common/services/clock.service';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import { SalaryTariff, SalaryTariffRate, TeacherSalaryTerm } from '../../database/entities';

/** The latest row whose month has started by `month` (`from_month` is a date, `month` a key). */
export function inForce<T extends { fromMonth: string }>(rows: readonly T[], month: MonthKey): T | null {
  const first = firstDayOfMonth(month);
  let found: T | null = null;
  for (const row of rows) {
    if (row.fromMonth <= first && (found === null || row.fromMonth > found.fromMonth)) found = row;
  }
  return found;
}

/**
 * A centre's salary tariffs (Settings → Salary tariffs).
 *
 * The amount is dated by month (`salary_tariff_rates`): a new amount applies
 * from the organization's current month and every earlier month keeps the one
 * it had. A rename is a label and shows everywhere.
 */
@Injectable()
export class SalaryTariffsService {
  private readonly tariffs: TenantRepository<SalaryTariff>;
  private readonly rates: TenantRepository<SalaryTariffRate>;
  private readonly terms: TenantRepository<TeacherSalaryTerm>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly clock: ClockService,
  ) {
    this.tariffs = repos.forEntity(SalaryTariff);
    this.rates = repos.forEntity(SalaryTariffRate);
    this.terms = repos.forEntity(TeacherSalaryTerm);
  }

  /** Every tariff, archived ones included, as the engine reads them. */
  async engineMap(): Promise<Map<string, SalaryTariffRow>> {
    const rows = await this.tariffs.find({ relations: { rates: true } });
    return new Map(
      rows.map((t) => [
        t.id,
        {
          id: t.id,
          type: t.type,
          name: t.name,
          rates: t.rates.map((r) => ({ fromMonth: monthKeyOf(r.fromMonth), amount: r.amount })),
        },
      ]),
    );
  }

  async hasAny(): Promise<boolean> {
    return this.tariffs.exists({ archivedAt: IsNull() });
  }

  async list(): Promise<SalaryTariffDto[]> {
    const rows = await this.tariffs.find({
      where: { archivedAt: IsNull() },
      relations: { rates: true },
      order: { name: 'ASC' },
    });
    const counts = await this.teacherCounts();
    return rows.map((t) => this.toDto(t, counts.get(t.id) ?? 0));
  }

  async create(dto: CreateSalaryTariffInput): Promise<SalaryTariffDto> {
    if (!(dto.amount > 0)) throw new BadRequestException(msg('salary.amountPositive'));
    const name = dto.name.trim();
    await this.assertNameFree(dto.type, name, null);
    const tariff = await this.tariffs.save(this.tariffs.create({ type: dto.type, name, archivedAt: null }));
    await this.rates.save(
      this.rates.create({
        tariffId: tariff.id,
        fromMonth: firstDayOfMonth(this.clock.currentMonthKey()),
        amount: dto.amount,
      }),
    );
    return this.one(tariff.id);
  }

  async update(id: string, dto: UpdateSalaryTariffInput): Promise<SalaryTariffDto> {
    const tariff = await this.require(id);
    if (dto.name !== undefined) {
      const name = dto.name.trim();
      await this.assertNameFree(tariff.type, name, tariff.id);
      if (name !== tariff.name) await this.tariffs.update(tariff.id, { name });
    }
    if (dto.amount !== undefined) {
      if (!(dto.amount > 0)) throw new BadRequestException(msg('salary.amountPositive'));
      await this.setAmount(tariff, dto.amount);
    }
    return this.one(tariff.id);
  }

  /**
   * Refused while any teacher (active or not) is on it this month, so their pay
   * cannot change without anyone noticing. Archived when only past months name
   * it, so those months still compute and show its name; deleted otherwise.
   */
  async remove(id: string): Promise<DeleteSalaryTariffResultDto> {
    const tariff = await this.require(id);
    const count = (await this.teacherCounts()).get(tariff.id) ?? 0;
    if (count > 0) throw new ConflictException(msg('salaryTariff.inUse', { count }));
    const named = await this.terms.exists({ tariffId: tariff.id });
    if (named) {
      await this.tariffs.update(tariff.id, { archivedAt: new Date() });
    } else {
      await this.tariffs.delete(tariff.id);
    }
    return { id: tariff.id, name: tariff.name, type: tariff.type, archived: named };
  }

  /** A tariff that may be given or edited: this organization's, not archived. */
  async require(id: string): Promise<SalaryTariff> {
    const tariff = await this.tariffs.findOne({ where: { id, archivedAt: IsNull() }, relations: { rates: true } });
    if (!tariff) throw new NotFoundException(msg('notFound.salaryTariff'));
    return tariff;
  }

  /** The amount a tariff has in a month. */
  amountIn(tariff: SalaryTariff, month: MonthKey): number | null {
    return inForce(tariff.rates ?? [], month)?.amount ?? null;
  }

  private async one(id: string): Promise<SalaryTariffDto> {
    const tariff = await this.tariffs.findOne({ where: { id }, relations: { rates: true } });
    if (!tariff) throw new NotFoundException(msg('notFound.salaryTariff'));
    const counts = await this.teacherCounts();
    return this.toDto(tariff, counts.get(tariff.id) ?? 0);
  }

  /**
   * From this month on. Setting the amount already in force does nothing, and
   * setting it back to last month's removes this month's row, so the history
   * only records real changes.
   */
  private async setAmount(tariff: SalaryTariff, amount: number): Promise<void> {
    const month = this.clock.currentMonthKey();
    const first = firstDayOfMonth(month);
    const rates = tariff.rates ?? [];
    if (inForce(rates, month)?.amount === amount) return;
    const thisMonth = rates.find((r) => r.fromMonth === first) ?? null;
    const before = inForce(
      rates.filter((r) => r.fromMonth < first),
      month,
    );
    if (thisMonth) {
      if (before && before.amount === amount) await this.rates.delete(thisMonth.id);
      else await this.rates.update(thisMonth.id, { amount });
      return;
    }
    await this.rates.save(this.rates.create({ tariffId: tariff.id, fromMonth: first, amount }));
  }

  private async assertNameFree(type: SalaryTariff['type'], name: string, exceptId: string | null): Promise<void> {
    const qb = this.tariffs
      .createQueryBuilder('t')
      .andWhere('t.type = :type', { type })
      .andWhere('LOWER(t.name) = LOWER(:name)', { name })
      .andWhere('t.archived_at IS NULL');
    if (exceptId) qb.andWhere('t.id <> :exceptId', { exceptId });
    if (await qb.getExists()) throw new ConflictException(msg('salaryTariff.nameTaken'));
  }

  /** How many teachers each tariff is in force for this month. */
  private async teacherCounts(): Promise<Map<string, number>> {
    const month = this.clock.currentMonthKey();
    const rows = await this.terms.find({ select: { id: true, teacherId: true, fromMonth: true, tariffId: true } });
    const byTeacher = new Map<string, TeacherSalaryTerm[]>();
    for (const row of rows) byTeacher.set(row.teacherId, [...(byTeacher.get(row.teacherId) ?? []), row]);
    const counts = new Map<string, number>();
    for (const list of byTeacher.values()) {
      const term = inForce(list, month);
      if (term?.tariffId) counts.set(term.tariffId, (counts.get(term.tariffId) ?? 0) + 1);
    }
    return counts;
  }

  private toDto(t: SalaryTariff, teacherCount: number): SalaryTariffDto {
    const month = this.clock.currentMonthKey();
    const rates = [...(t.rates ?? [])].sort((a, b) => b.fromMonth.localeCompare(a.fromMonth));
    // A tariff made this month always has a rate; one whose only rate lies
    // ahead cannot exist, but fall back to the earliest rather than throw.
    const current = inForce(rates, month) ?? rates[rates.length - 1] ?? null;
    return {
      id: t.id,
      type: t.type,
      name: t.name,
      amount: current?.amount ?? 0,
      amountFrom: current ? monthKeyOf(current.fromMonth) : month,
      history: rates.map((r) => ({ fromMonth: monthKeyOf(r.fromMonth), amount: r.amount })),
      teacherCount,
      createdAt: t.createdAt.toISOString(),
    };
  }
}
