import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { LessThanOrEqual, MoreThanOrEqual } from 'typeorm';
import type { AcademicYearDto, GradingPeriodDto } from '@edu/contracts';
import { msg } from '../../common/i18n';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import { AcademicYear, GradingPeriod } from '../../database/entities';
import type {
  CreateAcademicYearDto,
  UpdateAcademicYearDto,
  UpdateGradingPeriodDto,
} from './dto/school.dto';
import { SchoolGroupDatesService } from './school-group-dates.service';
import { toAcademicYearDto, toPeriodDto } from './school.serializers';

const DAY = 86_400_000;
const toTime = (d: string) => Date.parse(`${d}T00:00:00Z`);
const toDate = (t: number) => new Date(t).toISOString().slice(0, 10);

/**
 * Splits a year into `count` consecutive, non-overlapping periods of nearly
 * equal length. Only a starting point: schools adjust the dates afterwards to
 * match their real holidays.
 */
export function splitIntoPeriods(
  startDate: string,
  endDate: string,
  count: number,
): { startDate: string; endDate: string }[] {
  const start = toTime(startDate);
  const totalDays = Math.round((toTime(endDate) - start) / DAY) + 1;
  const out: { startDate: string; endDate: string }[] = [];
  for (let i = 0; i < count; i++) {
    const from = start + Math.floor((totalDays * i) / count) * DAY;
    const to = start + (Math.floor((totalDays * (i + 1)) / count) - 1) * DAY;
    out.push({ startDate: toDate(from), endDate: toDate(to) });
  }
  return out;
}

@Injectable()
export class AcademicYearsService {
  private readonly years: TenantRepository<AcademicYear>;
  private readonly periods: TenantRepository<GradingPeriod>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly groupDates: SchoolGroupDatesService,
  ) {
    this.years = repos.forEntity(AcademicYear);
    this.periods = repos.forEntity(GradingPeriod);
  }

  async list(): Promise<AcademicYearDto[]> {
    const years = await this.years.find({ relations: { periods: true }, order: { startDate: 'DESC' } });
    return years.map(toAcademicYearDto);
  }

  async findOne(id: string): Promise<AcademicYearDto> {
    const year = await this.years.findOne({ where: { id }, relations: { periods: true } });
    if (!year) throw new NotFoundException(msg('notFound.academicYear'));
    return toAcademicYearDto(year);
  }

  /**
   * Two school years can't share a day (the owner's decision of 2026-11-26):
   * "which year is 15 October in" must have one answer.
   */
  private async assertNoOverlap(startDate: string, endDate: string, exceptId?: string): Promise<void> {
    const clash = await this.years.find({
      where: { startDate: LessThanOrEqual(endDate), endDate: MoreThanOrEqual(startDate) },
    });
    const other = clash.find((y) => y.id !== exceptId);
    if (other) throw new ConflictException(msg('school.yearOverlaps', { name: other.name }));
  }

  async create(dto: CreateAcademicYearDto): Promise<AcademicYearDto> {
    if (dto.startDate >= dto.endDate) throw new BadRequestException(msg('school.yearDates'));
    await this.assertNoOverlap(dto.startDate, dto.endDate);
    const year = await this.years.save(
      this.years.create({
        name: dto.name.trim(),
        startDate: dto.startDate,
        endDate: dto.endDate,
        periodType: dto.periodType,
        status: dto.status ?? 'planned',
      }),
    );

    const count = dto.periodType === 'quarter' ? 4 : 2;
    const prefix = dto.periodType === 'quarter' ? 'Q' : 'S';
    const ranges = splitIntoPeriods(dto.startDate, dto.endDate, count);
    await this.periods.save(
      ranges.map((r, i) =>
        this.periods.create({
          academicYearId: year.id,
          name: `${prefix}${i + 1}`,
          sequence: i + 1,
          startDate: r.startDate,
          endDate: r.endDate,
        }),
      ),
    );
    return this.findOne(year.id);
  }

  async update(id: string, dto: UpdateAcademicYearDto): Promise<AcademicYearDto> {
    const current = await this.findOne(id);
    const startDate = dto.startDate ?? current.startDate;
    const endDate = dto.endDate ?? current.endDate;
    if (startDate >= endDate) throw new BadRequestException(msg('school.yearDates'));
    if (startDate !== current.startDate || endDate !== current.endDate) await this.assertNoOverlap(startDate, endDate, id);
    await this.years.update(id, {
      ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
      ...(dto.startDate !== undefined ? { startDate } : {}),
      ...(dto.endDate !== undefined ? { endDate } : {}),
      ...(dto.status !== undefined ? { status: dto.status } : {}),
    } as Partial<AcademicYear>);
    // A school's groups end with the year of their classes.
    if (endDate !== current.endDate) await this.groupDates.syncYear(id);
    return this.findOne(id);
  }

  /** Only an empty year can go; anything referencing it makes the database refuse. */
  async remove(id: string): Promise<AcademicYearDto> {
    const current = await this.findOne(id);
    await this.years.delete(id);
    return current;
  }

  async updatePeriod(id: string, dto: UpdateGradingPeriodDto): Promise<GradingPeriodDto> {
    const period = await this.periods.findOne({ where: { id }, relations: { academicYear: true } });
    if (!period) throw new NotFoundException(msg('notFound.gradingPeriod'));

    const startDate = dto.startDate ?? period.startDate;
    const endDate = dto.endDate ?? period.endDate;
    if (startDate > endDate) throw new BadRequestException(msg('school.periodDates'));
    const year = period.academicYear;
    if (startDate < year.startDate || endDate > year.endDate) {
      throw new BadRequestException(msg('school.periodDatesOutsideYear'));
    }

    const patch: Partial<GradingPeriod> = { startDate, endDate };
    if (dto.locked !== undefined && dto.locked !== period.locked) {
      patch.locked = dto.locked;
      patch.lockedAt = dto.locked ? new Date() : null;
    }
    await this.periods.update(id, patch);
    const saved = await this.periods.findOneById(id);
    return toPeriodDto(saved!);
  }
}
