import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  BuiltinLessonType,
  LessonTypeDto,
  SchoolSettingsDto,
  SubjectDto,
  TimeSlotDto,
  Weekday,
} from '@edu/contracts';
import { msg } from '../../common/i18n';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import { CurriculumItem, Grade, LessonType, Settings, Subject, TimeSlot } from '../../database/entities';
import type {
  CreateLessonTypeDto,
  CreateSubjectDto,
  CreateTimeSlotDto,
  UpdateLessonTypeDto,
  UpdateSchoolSettingsDto,
  UpdateSubjectDto,
  UpdateTimeSlotDto,
} from './dto/school.dto';
import { hhmm, toLessonTypeDto, toSubjectDto, toTimeSlotDto } from './school.serializers';

const DEFAULT_WORKING_DAYS: Weekday[] = [1, 2, 3, 4, 5, 6];

/**
 * The lesson types every school starts with. The English names are a fallback:
 * a type carrying a code is shown in the reader's own language, so these are
 * only what an untranslated export would say.
 */
const DEFAULT_LESSON_TYPES: { code: BuiltinLessonType; name: string }[] = [
  { code: 'lesson', name: 'Lesson' },
  { code: 'control_work', name: 'Control work' },
  { code: 'practical', name: 'Practical' },
  { code: 'laboratory', name: 'Laboratory' },
  { code: 'test', name: 'Test' },
  { code: 'exam', name: 'Exam' },
];

/** Time slots, working days, subjects and lesson types — the school's setup. */
@Injectable()
export class SchoolConfigService {
  private readonly slots: TenantRepository<TimeSlot>;
  private readonly settings: TenantRepository<Settings>;
  private readonly subjects: TenantRepository<Subject>;
  private readonly lessonTypes: TenantRepository<LessonType>;
  private readonly curriculum: TenantRepository<CurriculumItem>;
  private readonly grades: TenantRepository<Grade>;

  constructor(repos: TenantRepositoryFactory) {
    this.slots = repos.forEntity(TimeSlot);
    this.settings = repos.forEntity(Settings);
    this.subjects = repos.forEntity(Subject);
    this.lessonTypes = repos.forEntity(LessonType);
    this.curriculum = repos.forEntity(CurriculumItem);
    this.grades = repos.forEntity(Grade);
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

  // ── Lesson types ──────────────────────────────────────────

  /**
   * The six defaults are created with the school, but a school that existed
   * before this feature has none until somebody looks — so the list repairs
   * itself on first read instead of assuming the migration reached it.
   */
  private async ensureLessonTypes(): Promise<void> {
    if (await this.lessonTypes.exists({})) return;
    await this.lessonTypes.save(
      DEFAULT_LESSON_TYPES.map((d, i) =>
        this.lessonTypes.create({ code: d.code, name: d.name, sequence: i + 1 }),
      ),
    );
  }

  async listLessonTypes(includeArchived = false): Promise<LessonTypeDto[]> {
    await this.ensureLessonTypes();
    const rows = await this.lessonTypes.find({
      where: includeArchived ? {} : { archived: false },
      order: { sequence: 'ASC', name: 'ASC' },
    });
    return rows.map(toLessonTypeDto);
  }

  async requireLessonType(id: string): Promise<LessonType> {
    const row = await this.lessonTypes.findOneById(id);
    if (!row) throw new NotFoundException(msg('notFound.lessonType'));
    return row;
  }

  /** What the curriculum gets when nobody chooses: the plain lesson. */
  async defaultLessonTypeId(): Promise<string | null> {
    await this.ensureLessonTypes();
    const row = await this.lessonTypes.findOne({ where: { code: 'lesson' } });
    return row?.id ?? null;
  }

  private async assertLessonTypeNameFree(name: string, exceptId?: string): Promise<void> {
    const qb = this.lessonTypes.createQueryBuilder('lt').andWhere('lower(lt.name) = lower(:name)', { name });
    if (exceptId) qb.andWhere('lt.id <> :id', { id: exceptId });
    if (await qb.getCount()) throw new ConflictException(msg('school.lessonTypeExists'));
  }

  async createLessonType(dto: CreateLessonTypeDto): Promise<LessonTypeDto> {
    await this.ensureLessonTypes();
    const name = dto.name.trim();
    await this.assertLessonTypeNameFree(name);
    const last = await this.lessonTypes.find({ order: { sequence: 'DESC' }, take: 1 });
    const saved = await this.lessonTypes.save(
      this.lessonTypes.create({ code: null, name, sequence: (last[0]?.sequence ?? 0) + 1 }),
    );
    return toLessonTypeDto(saved);
  }

  async updateLessonType(id: string, dto: UpdateLessonTypeDto): Promise<LessonTypeDto> {
    const row = await this.requireLessonType(id);
    if (dto.name !== undefined) await this.assertLessonTypeNameFree(dto.name.trim(), id);
    await this.lessonTypes.update(id, {
      ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
      ...(dto.sequence !== undefined ? { sequence: dto.sequence } : {}),
      ...(dto.archived !== undefined ? { archived: dto.archived } : {}),
    } as Partial<LessonType>);
    return toLessonTypeDto((await this.lessonTypes.findOneById(id)) ?? row);
  }

  /**
   * Only a school's own type, and only while nothing points at it. The six
   * built-ins can be renamed or hidden but never removed, so every mark ever
   * given keeps a type to name it by.
   */
  async removeLessonType(id: string): Promise<LessonTypeDto> {
    const row = await this.requireLessonType(id);
    if (row.code) throw new ConflictException(msg('school.lessonTypeBuiltin'));
    const used =
      (await this.curriculum.exists({ lessonTypeId: id })) || (await this.grades.exists({ lessonTypeId: id }));
    if (used) throw new ConflictException(msg('school.lessonTypeInUse'));
    await this.lessonTypes.delete(id);
    return toLessonTypeDto(row);
  }
}
