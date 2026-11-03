import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Not } from 'typeorm';
import type { LessonDto, RoomConflictDto, Weekday } from '@edu/contracts';
import { msg } from '../../common/i18n';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import {
  ClassSubjectAssignment,
  CurriculumItem,
  Lesson,
  SchoolClass,
  Subject,
  TimeSlot,
} from '../../database/entities';
import type {
  CreateLessonDto,
  LessonQueryDto,
  RoomConflictQueryDto,
  UpdateLessonDto,
} from './dto/school.dto';
import { ClockService } from '../../common/services/clock.service';
import { ScheduleClashService } from '../schedules/schedule-clash.service';
import { SchoolAccessService } from './school-access.service';
import { SchoolConfigService } from './school-config.service';
import { className, teacherName, toLessonDto } from './school.serializers';

const RELATIONS = { schoolClass: true, subject: true, teacher: true, lessonType: true } as const;

/**
 * The weekly timetable. Every rule from the specification is enforced here,
 * with the two conflict rules also enforced by unique indexes underneath:
 *  - a class has at most one lesson per slot;
 *  - a teacher has at most one lesson per slot, across all classes;
 *  - only subjects assigned to the class may be scheduled;
 *  - lessons fall on the school's working days.
 * Weekly-hour totals are reported, not enforced — schools may deliberately
 * schedule more or fewer than the curriculum says.
 */
@Injectable()
export class ScheduleService {
  private readonly lessons: TenantRepository<Lesson>;
  private readonly classes: TenantRepository<SchoolClass>;
  private readonly assignments: TenantRepository<ClassSubjectAssignment>;
  private readonly slots: TenantRepository<TimeSlot>;
  private readonly subjects: TenantRepository<Subject>;
  private readonly curriculum: TenantRepository<CurriculumItem>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly access: SchoolAccessService,
    private readonly config: SchoolConfigService,
    private readonly clash: ScheduleClashService,
    private readonly clock: ClockService,
  ) {
    this.lessons = repos.forEntity(Lesson);
    this.classes = repos.forEntity(SchoolClass);
    this.assignments = repos.forEntity(ClassSubjectAssignment);
    this.slots = repos.forEntity(TimeSlot);
    this.subjects = repos.forEntity(Subject);
    this.curriculum = repos.forEntity(CurriculumItem);
  }

  /**
   * Rooms are free text on purpose — schools split them, share them and
   * rename them mid-year — so a double booking is reported, not refused. The
   * timetable form asks before saving and shows what else is in the room.
   */
  async roomConflicts(q: RoomConflictQueryDto): Promise<RoomConflictDto[]> {
    const room = q.room.trim();
    if (!room) return [];
    const rows = await this.lessons
      .createQueryBuilder('l')
      .leftJoinAndSelect('l.schoolClass', 'c')
      .leftJoinAndSelect('l.subject', 'sub')
      .andWhere('l.academic_year_id = :yearId', { yearId: q.academicYearId })
      .andWhere('l.day_of_week = :day', { day: q.dayOfWeek })
      .andWhere('l.time_slot_id = :slotId', { slotId: q.timeSlotId })
      .andWhere('lower(l.room) = lower(:room)', { room })
      .andWhere(q.exceptId ? 'l.id <> :exceptId' : '1=1', { exceptId: q.exceptId })
      .getMany();
    return rows.map((l) => ({
      lessonId: l.id,
      className: l.schoolClass ? className(l.schoolClass) : '',
      subjectName: l.subject?.name ?? '',
    }));
  }

  async list(query: LessonQueryDto): Promise<LessonDto[]> {
    // A teacher sees only their own timetable, whatever they ask for.
    const teacher = await this.access.currentTeacher();
    const where = {
      ...(query.classId ? { classId: query.classId } : {}),
      ...(query.academicYearId ? { academicYearId: query.academicYearId } : {}),
      ...(teacher ? { teacherId: teacher.id } : query.teacherId ? { teacherId: query.teacherId } : {}),
    };
    if (!query.classId && !query.teacherId && !teacher && !query.academicYearId) return [];
    const rows = await this.lessons.find({ where, relations: RELATIONS });
    return rows.map(toLessonDto);
  }

  private async requireLesson(id: string): Promise<Lesson> {
    const lesson = await this.lessons.findOne({ where: { id }, relations: RELATIONS });
    if (!lesson) throw new NotFoundException(msg('notFound.lesson'));
    return lesson;
  }

  private async validate(input: {
    lessonId?: string;
    classId: string;
    subjectId: string;
    timeSlotId: string;
    dayOfWeek: Weekday;
    teacherId: string | null | undefined;
    lessonTypeId: string | null | undefined;
  }): Promise<{ schoolClass: SchoolClass; teacherId: string | null; lessonTypeId: string | null }> {
    const schoolClass = await this.classes.findOne({ where: { id: input.classId }, relations: { academicYear: true } });
    if (!schoolClass) throw new NotFoundException(msg('notFound.schoolClass'));
    await this.access.assertYearOpen(schoolClass.academicYear);

    const { workingDays } = await this.config.getSettings();
    if (!workingDays.includes(input.dayOfWeek)) throw new BadRequestException(msg('school.dayNotWorking'));
    if (!(await this.slots.exists({ id: input.timeSlotId }))) throw new NotFoundException(msg('notFound.timeSlot'));

    const subject = await this.subjects.findOneById(input.subjectId);
    if (!subject) throw new NotFoundException(msg('notFound.subject'));
    const assignment = await this.assignments.findOne({
      where: { classId: input.classId, subjectId: input.subjectId },
    });
    if (!assignment) {
      throw new BadRequestException(
        msg('school.subjectNotInClass', { subject: subject.name, class: className(schoolClass) }),
      );
    }
    const teacherId = input.teacherId === undefined ? assignment.teacherId : input.teacherId;

    // A lesson is the kind of lesson the curriculum planned for the subject,
    // unless this one cell is deliberately something else.
    let lessonTypeId = input.lessonTypeId ?? null;
    if (input.lessonTypeId === undefined) {
      const planned = await this.curriculum.findOne({
        where: {
          academicYearId: schoolClass.academicYearId,
          gradeLevel: schoolClass.gradeLevel,
          subjectId: input.subjectId,
        },
      });
      lessonTypeId = planned?.lessonTypeId ?? (await this.config.defaultLessonTypeId());
    } else if (input.lessonTypeId) {
      await this.config.requireLessonType(input.lessonTypeId);
    }

    const except = input.lessonId ? { id: Not(input.lessonId) } : {};
    const classClash = await this.lessons.findOne({
      where: { ...except, classId: input.classId, dayOfWeek: input.dayOfWeek, timeSlotId: input.timeSlotId },
      relations: RELATIONS,
    });
    if (classClash) {
      throw new ConflictException(
        msg('school.classSlotTaken', { class: className(schoolClass), subject: classClash.subject?.name ?? '' }),
      );
    }
    if (teacherId) {
      const teacherClash = await this.lessons.findOne({
        where: {
          ...except,
          academicYearId: schoolClass.academicYearId,
          teacherId,
          dayOfWeek: input.dayOfWeek,
          timeSlotId: input.timeSlotId,
        },
        relations: RELATIONS,
      });
      if (teacherClash) {
        throw new ConflictException(
          msg('school.teacherSlotTaken', {
            teacher: teacherName(teacherClash.teacher) ?? '',
            class: teacherClash.schoolClass ? className(teacherClash.schoolClass) : '',
          }),
        );
      }
      const slot = await this.slots.findOneById(input.timeSlotId);
      const today = this.clock.today();
      const year = schoolClass.academicYear;
      if (slot) {
        await this.clash.refuseIfTeacherBusy(
          teacherId,
          input.dayOfWeek,
          slot,
          year.startDate > today ? year.startDate : today,
          year.endDate,
        );
      }
    }
    return { schoolClass, teacherId: teacherId ?? null, lessonTypeId };
  }

  async create(dto: CreateLessonDto): Promise<LessonDto> {
    const { schoolClass, teacherId, lessonTypeId } = await this.validate({
      ...dto,
      teacherId: dto.teacherId,
      lessonTypeId: dto.lessonTypeId,
    });
    const saved = await this.lessons.save(
      this.lessons.create({
        academicYearId: schoolClass.academicYearId,
        classId: dto.classId,
        subjectId: dto.subjectId,
        teacherId,
        lessonTypeId,
        timeSlotId: dto.timeSlotId,
        dayOfWeek: dto.dayOfWeek,
        room: dto.room?.trim() || null,
      }),
    );
    return toLessonDto(await this.requireLesson(saved.id));
  }

  async update(id: string, dto: UpdateLessonDto): Promise<LessonDto> {
    const current = await this.requireLesson(id);
    const subjectChanged = dto.subjectId !== undefined && dto.subjectId !== current.subjectId;
    const { teacherId, lessonTypeId } = await this.validate({
      lessonId: id,
      classId: current.classId,
      subjectId: dto.subjectId ?? current.subjectId,
      timeSlotId: dto.timeSlotId ?? current.timeSlotId,
      dayOfWeek: dto.dayOfWeek ?? current.dayOfWeek,
      // A new subject brings its own assigned teacher and lesson type unless
      // one is given; otherwise this cell keeps what it had.
      teacherId: dto.teacherId !== undefined ? dto.teacherId : subjectChanged ? undefined : current.teacherId,
      lessonTypeId:
        dto.lessonTypeId !== undefined ? dto.lessonTypeId : subjectChanged ? undefined : current.lessonTypeId,
    });
    await this.lessons.update(id, {
      subjectId: dto.subjectId ?? current.subjectId,
      timeSlotId: dto.timeSlotId ?? current.timeSlotId,
      dayOfWeek: dto.dayOfWeek ?? current.dayOfWeek,
      teacherId,
      lessonTypeId,
      ...(dto.room !== undefined ? { room: dto.room?.trim() || null } : {}),
    } as Partial<Lesson>);
    return toLessonDto(await this.requireLesson(id));
  }

  async remove(id: string): Promise<LessonDto> {
    const current = await this.requireLesson(id);
    const schoolClass = await this.classes.findOne({ where: { id: current.classId }, relations: { academicYear: true } });
    if (schoolClass) await this.access.assertYearOpen(schoolClass.academicYear);
    await this.lessons.delete(id);
    return toLessonDto(current);
  }
}
