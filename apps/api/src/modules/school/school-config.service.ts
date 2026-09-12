import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { SchoolSettingsDto, SubjectDto, TimeSlotDto, Weekday } from '@edu/contracts';
import { msg } from '../../common/i18n';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import { Settings, Subject, TimeSlot } from '../../database/entities';
import type {
  CreateSubjectDto,
  CreateTimeSlotDto,
  UpdateSchoolSettingsDto,
  UpdateSubjectDto,
  UpdateTimeSlotDto,
} from './dto/school.dto';
import { hhmm, toSubjectDto, toTimeSlotDto } from './school.serializers';

const DEFAULT_WORKING_DAYS: Weekday[] = [1, 2, 3, 4, 5, 6];

/** Time slots, working days and the subject list — the school's own setup. */
@Injectable()
export class SchoolConfigService {
  private readonly slots: TenantRepository<TimeSlot>;
  private readonly settings: TenantRepository<Settings>;
  private readonly subjects: TenantRepository<Subject>;

  constructor(repos: TenantRepositoryFactory) {
    this.slots = repos.forEntity(TimeSlot);
    this.settings = repos.forEntity(Settings);
    this.subjects = repos.forEntity(Subject);
  }

  // ── Time slots ────────────────────────────────────────────────────────

  async listSlots(): Promise<TimeSlotDto[]> {
    const slots = await this.slots.find({ order: { lessonNumber: 'ASC' } });
    return slots.map(toTimeSlotDto);
  }

  /** Two lessons cannot share any minute of the school day. */
  private async assertNoOverlap(startTime: string, endTime: string, exceptId?: string): Promise<void> {
    if (startTime >= endTime) throw new BadRequestException(msg('school.slotTimeOrder'));
    const others = await this.slots.find();
    for (const s of others) {
      if (s.id === exceptId) continue;
      const start = hhmm(s.startTime);
      const end = hhmm(s.endTime);
      if (startTime < end && start < endTime) {
        throw new ConflictException(
          msg('school.slotOverlap', { number: s.lessonNumber, start, end }),
        );
      }
    }
  }

  async createSlot(dto: CreateTimeSlotDto): Promise<TimeSlotDto> {
    await this.assertNoOverlap(dto.startTime, dto.endTime);
    const saved = await this.slots.save(this.slots.create(dto));
    return toTimeSlotDto(saved);
  }

  async updateSlot(id: string, dto: UpdateTimeSlotDto): Promise<TimeSlotDto> {
    const slot = await this.slots.findOneById(id);
    if (!slot) throw new NotFoundException(msg('notFound.timeSlot'));
    const startTime = dto.startTime ?? hhmm(slot.startTime);
    const endTime = dto.endTime ?? hhmm(slot.endTime);
    await this.assertNoOverlap(startTime, endTime, id);
    await this.slots.update(id, { ...dto } as Partial<TimeSlot>);
    return toTimeSlotDto((await this.slots.findOneById(id))!);
  }

  async removeSlot(id: string): Promise<TimeSlotDto> {
    const slot = await this.slots.findOneById(id);
    if (!slot) throw new NotFoundException(msg('notFound.timeSlot'));
    await this.slots.delete(id);
    return toTimeSlotDto(slot);
  }

  // ── Working days ──────────────────────────────────────────────────────

  async getSettings(): Promise<SchoolSettingsDto> {
    const row = await this.settings.findOne({});
    const days = (row?.workingDays ?? DEFAULT_WORKING_DAYS).map(Number) as Weekday[];
    return { workingDays: [...days].sort((a, b) => a - b) };
  }

  async updateSettings(dto: UpdateSchoolSettingsDto): Promise<SchoolSettingsDto> {
    const workingDays = [...new Set(dto.workingDays)].sort((a, b) => a - b);
    const row = await this.settings.findOne({});
    if (row) {
      await this.settings.update(row.id, { workingDays } as Partial<Settings>);
    } else {
      await this.settings.save(
        this.settings.create({ paymentMethods: [], groupLevels: [], subjects: [], workingDays }),
      );
    }
    return this.getSettings();
  }

  // ── Subjects ──────────────────────────────────────────────────────────

  async listSubjects(includeArchived = false): Promise<SubjectDto[]> {
    const rows = await this.subjects.find({
      where: includeArchived ? {} : { archived: false },
      order: { name: 'ASC' },
    });
    return rows.map(toSubjectDto);
  }

  async createSubject(dto: CreateSubjectDto): Promise<SubjectDto> {
    const saved = await this.subjects.save(this.subjects.create({ name: dto.name.trim() }));
    return toSubjectDto(saved);
  }

  /** Finds a subject by name (any case) or creates it — for "type a new one". */
  async findOrCreateSubject(name: string): Promise<Subject> {
    const trimmed = name.trim();
    const existing = await this.subjects
      .createQueryBuilder('s')
      .andWhere('lower(s.name) = lower(:name)', { name: trimmed })
      .getOne();
    if (existing) {
      if (existing.archived) await this.subjects.update(existing.id, { archived: false } as Partial<Subject>);
      return existing;
    }
    return this.subjects.save(this.subjects.create({ name: trimmed }));
  }

  async updateSubject(id: string, dto: UpdateSubjectDto): Promise<SubjectDto> {
    const subject = await this.subjects.findOneById(id);
    if (!subject) throw new NotFoundException(msg('notFound.subject'));
    await this.subjects.update(id, {
      ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
      ...(dto.archived !== undefined ? { archived: dto.archived } : {}),
    } as Partial<Subject>);
    return toSubjectDto((await this.subjects.findOneById(id))!);
  }
}
