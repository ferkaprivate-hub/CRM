import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { In, IsNull, MoreThanOrEqual, type FindManyOptions, type FindOptionsWhere } from 'typeorm';
import type { DateOnly, TeacherClassSubjectDto, TeacherGroupDto, TeacherTeachingDto, TeacherTelegramDto } from '@edu/contracts';
import { TenantContext } from '../../common/tenant/tenant-context';
import { CrudService } from '../../common/services/crud.service';
import { fullNameContains } from '../../common/services/list-search';
import { ClockService } from '../../common/services/clock.service';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import {
  AcademicYear,
  ClassSubjectAssignment,
  Course,
  CourseSchedule,
  Lesson,
  SalaryAdjustment,
  SalaryPayout,
  Teacher,
  TeacherBotLink,
  TeacherWorkPeriod,
} from '../../database/entities';
import { msg } from '../../common/i18n';
import { groupPhase } from '../courses/group-phase';
import { TelegramBotsService } from '../integrations/telegram/telegram-bots.service';
import { className } from '../school/school.serializers';
import type { CreateTeacherDto, UpdateTeacherDto } from './dto/teacher.dto';

/** The fields of the teacher form that are not columns of `teachers`. */
type Extra = 'startedOn' | 'leftOn' | 'salaryTariffId';

@Injectable()
export class TeachersService extends CrudService<Teacher> {
  private readonly schedules;
  private readonly lessons;
  private readonly years;
  private readonly periods;
  private readonly payouts;
  private readonly adjustments;
  private readonly courses;
  private readonly assignments;

  private readonly botLinks;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly clock: ClockService,
    private readonly tenant: TenantContext,
    private readonly bots: TelegramBotsService,
  ) {
    super(
      repos,
      Teacher,
      'notFound.teacher',
      ['phone', 'email'],
      ['firstName', 'lastName', 'status', 'createdAt'],
      { column: 'firstName', dir: 'ASC' },
    );
    this.schedules = repos.forEntity(CourseSchedule);
    this.lessons = repos.forEntity(Lesson);
    this.years = repos.forEntity(AcademicYear);
    this.periods = repos.forEntity(TeacherWorkPeriod);
    this.payouts = repos.forEntity(SalaryPayout);
    this.adjustments = repos.forEntity(SalaryAdjustment);
    this.courses = repos.forEntity(Course);
    this.assignments = repos.forEntity(ClassSubjectAssignment);
    this.botLinks = repos.forEntity(TeacherBotLink);
  }

  /**
   * Whether the attendance reminders reach the teacher's Telegram, for the
   * director on the teacher's page: linked, and the attendance bot started (one
   * linked through another bot has to open this one). A course centre's only; a
   * school has none of #15.
   */
  private async telegramOf(teacher: Teacher): Promise<TeacherTelegramDto | null> {
    if (this.tenant.orgType !== 'course_center') return null;
    const link = teacher.userId ? await this.botLinks.findOne({ where: { userId: teacher.userId } }) : null;
    const { attendance } = await this.bots.centreBots();
    const linked = Boolean(link?.chatId && link.linkedAt && (!attendance || link.botIds.includes(attendance.telegramId)));
    return {
      hasAccount: teacher.userId !== null,
      linked,
      username: linked ? (link?.telegramUsername ?? null) : null,
      name: linked ? (link?.telegramName ?? null) : null,
      linkedAt: linked && link?.linkedAt ? link.linkedAt.toISOString() : null,
    };
  }

  protected override readonly thenBy = { lastName: 'ASC' } as const;

  protected override searchWhere(pattern: string): FindOptionsWhere<Teacher>[] {
    return [{ firstName: fullNameContains(pattern) }, ...super.searchWhere(pattern)];
  }

  /** The sign-in account and work periods come along: the list shows login status and the start date. */
  protected override listRelations(): FindManyOptions<Teacher>['relations'] {
    return { user: true, workPeriods: true };
  }

  /**
   * A new teacher starts a work period on `startedOn` (today when omitted;
   * any date, so staff can type the real start of someone who has taught here
   * for years). One added as inactive gets a period that has already ended.
   */
  async createTeacher(dto: CreateTeacherDto): Promise<Teacher> {
    const data = this.columns(dto);
    const teacher = await this.repo.save(this.repo.create(data));
    const today = this.clock.today();
    const startedOn = dto.startedOn || today;
    const endedOn = teacher.status === 'inactive' ? (startedOn > today ? startedOn : today) : null;
    await this.periods.save(this.periods.create({ teacherId: teacher.id, startedOn, endedOn }));
    return this.findOne(teacher.id);
  }

  /**
   * Work periods follow the status, as `student_class_history` follows a
   * class: setting a teacher inactive ends the open period on `leftOn` (today
   * when omitted), and setting them active again opens a new one on
   * `startedOn`. Without a status change, `startedOn` corrects the open
   * period's start and `leftOn` the last period's end — a correction that can
   * change a past month's monthly pay, like a register correction.
   */
  async updateTeacher(id: string, dto: UpdateTeacherDto): Promise<Teacher> {
    const teacher = await this.findOne(id);
    const today = this.clock.today();
    const periods = [...(teacher.workPeriods ?? [])].sort((a, b) => a.startedOn.localeCompare(b.startedOn));
    const latest = periods[periods.length - 1] ?? null;
    const open = periods.find((p) => p.endedOn === null) ?? null;
    const was = teacher.status;
    const next = dto.status ?? was;

    if (was === 'active' && next === 'inactive') {
      const leftOn = dto.leftOn || today;
      this.assertLeave(leftOn, open ?? latest, today);
      if (open) await this.periods.update(open.id, { endedOn: leftOn });
    } else if (was === 'inactive' && next === 'active') {
      const startedOn = dto.startedOn || today;
      if (latest?.endedOn && startedOn <= latest.endedOn) {
        throw new BadRequestException(msg('teacher.returnBeforeLeave', { date: latest.endedOn }));
      }
      await this.periods.save(this.periods.create({ teacherId: teacher.id, startedOn, endedOn: null }));
    } else if (next === 'active' && dto.startedOn) {
      const before = periods.filter((p) => p !== open).pop() ?? null;
      if (before?.endedOn && dto.startedOn <= before.endedOn) {
        throw new BadRequestException(msg('teacher.returnBeforeLeave', { date: before.endedOn }));
      }
      if (open) await this.periods.update(open.id, { startedOn: dto.startedOn });
      else await this.periods.save(this.periods.create({ teacherId: teacher.id, startedOn: dto.startedOn, endedOn: null }));
    } else if (next === 'inactive' && dto.leftOn && latest) {
      this.assertLeave(dto.leftOn, latest, today);
      await this.periods.update(latest.id, { endedOn: dto.leftOn });
    }

    const data = this.columns(dto);
    if (Object.keys(data).length > 0) await this.repo.update(id, data);
    return this.findOne(id);
  }

  /**
   * A teacher still teaching can't be deleted (the owner's decision of
   * 2026-11-26): deleting one left their running lessons with no teacher.
   * At a centre that is a schedule that has not ended; at a school a
   * timetable lesson in a year that has not ended. Give those lessons another
   * teacher (or let them end) first. Nor can one who has been paid a salary or
   * given a KPI or a penalty, cancelled ones included: money depends on them.
   */
  override async remove(id: string): Promise<Teacher> {
    await this.findOne(id);
    const today = this.clock.today();
    const teaching =
      (await this.schedules.exists({ teacherId: id, endDate: IsNull() })) ||
      (await this.schedules.exists({ teacherId: id, endDate: MoreThanOrEqual(today) }));
    let timetable = false;
    if (!teaching) {
      const current = await this.years.find({ where: { endDate: MoreThanOrEqual(today) } });
      timetable = current.length > 0 && (await this.lessons.exists({ teacherId: id, academicYearId: In(current.map((y) => y.id)) }));
    }
    if (teaching || timetable) throw new ConflictException(msg('teacher.stillTeaching'));
    if (await this.payouts.exists({ teacherId: id })) throw new ConflictException(msg('teacher.hasPayouts'));
    if (await this.adjustments.exists({ teacherId: id })) throw new ConflictException(msg('teacher.hasAdjustments'));
    return super.remove(id);
  }

  /**
   * What a teacher teaches, for their page: the groups naming them (as the
   * group's own teacher or on a schedule), and at a school the classes and
   * subjects assigned to them in a year that has not ended.
   */
  async teaching(id: string): Promise<TeacherTeachingDto> {
    const teacher = await this.findOne(id);
    const today = this.clock.today();
    const [main, schedules, assignments] = await Promise.all([
      this.courses.find({ where: { teacherId: id } }),
      this.schedules.find({ where: { teacherId: id }, relations: { course: true } }),
      this.assignments
        .createQueryBuilder('a')
        .innerJoinAndSelect('a.schoolClass', 'c')
        .innerJoinAndSelect('c.academicYear', 'y')
        .innerJoinAndSelect('a.subject', 's')
        .andWhere('a.teacher_id = :id', { id })
        .andWhere('y.end_date >= :today', { today })
        .getMany(),
    ]);

    const groups = new Map<string, TeacherGroupDto>();
    const add = (course: Course, isMain: boolean, onSchedule: boolean) => {
      const known = groups.get(course.id);
      groups.set(course.id, {
        id: course.id,
        name: course.name,
        subject: course.subject,
        phase: groupPhase(course.startDate, course.endDate, today),
        isMain: (known?.isMain ?? false) || isMain,
        onSchedule: (known?.onSchedule ?? false) || onSchedule,
      });
    };
    for (const course of main) add(course, true, false);
    for (const schedule of schedules) {
      const running = schedule.endDate === null || schedule.endDate >= today;
      add(schedule.course, false, running);
    }
    const phaseOrder = { active: 0, notStarted: 1, ended: 2 } as Record<string, number>;

    const classSubjects: TeacherClassSubjectDto[] = assignments
      .map((a) => ({
        classId: a.classId,
        className: className(a.schoolClass),
        subjectName: a.subject.name,
        academicYearName: a.schoolClass.academicYear?.name ?? '',
      }))
      .sort((a, b) => a.className.localeCompare(b.className, undefined, { numeric: true }) || a.subjectName.localeCompare(b.subjectName));

    return {
      groups: [...groups.values()].sort(
        (a, b) => (phaseOrder[a.phase] ?? 9) - (phaseOrder[b.phase] ?? 9) || a.name.localeCompare(b.name),
      ),
      classSubjects,
      workPeriods: [...(teacher.workPeriods ?? [])]
        .sort((a, b) => b.startedOn.localeCompare(a.startedOn))
        .map((p) => ({ startedOn: p.startedOn, endedOn: p.endedOn })),
      telegram: await this.telegramOf(teacher),
    };
  }

  private assertLeave(leftOn: DateOnly, period: TeacherWorkPeriod | null, today: DateOnly): void {
    if (leftOn > today) throw new BadRequestException(msg('teacher.leaveInFuture'));
    if (period && leftOn < period.startedOn) {
      throw new BadRequestException(msg('teacher.leaveBeforeStart', { date: period.startedOn }));
    }
  }

  /** The form minus the fields that are not columns of `teachers`. */
  private columns<T extends Partial<Record<Extra, unknown>>>(dto: T): Omit<T, Extra> {
    const { startedOn: _s, leftOn: _l, salaryTariffId: _t, ...rest } = dto;
    return rest;
  }
}
