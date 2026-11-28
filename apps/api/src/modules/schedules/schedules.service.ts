import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { currentTime } from '@edu/core';
import type {
  ChangePreviewDto,
  CourseSessionDto,
  DateOnly,
  NextLessonDto,
  ScheduleDto,
  ScheduleListDto,
  SchedulePreviewDto,
} from '@edu/contracts';
import { msg } from '../../common/i18n';
import { toCourseSessionDto } from '../../common/serializers';
import { ClockService } from '../../common/services/clock.service';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import { Course, CourseLesson, CourseSchedule, CourseSession, Room, Teacher } from '../../database/entities';
import { addDays } from '../school/school.dates';
import { CentreGroupDatesService } from './centre-group-dates.service';
import type { ChangeScheduleDto, CreateScheduleDto } from './dto/schedule.dto';
import { OPEN_ENDED_DAYS, dottedDate, effectiveRange, hhmm, scheduleStatus, slotDates } from './lesson-dates';
import { type Candidate, ScheduleClashService, type SlotInput } from './schedule-clash.service';

/** The palette has this many colours; past that they repeat. */
const COLOURS = 8;

const RELATIONS = { teacher: true, sessions: { room: true } } as const;

const name = (t: Teacher | null | undefined): string | null => (t ? `${t.firstName} ${t.lastName}`.trim() : null);

const bySlot = (a: { dayOfWeek: number; startTime: string }, b: { dayOfWeek: number; startTime: string }) =>
  a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime);

/** The same lessons in the same places, whatever order they were typed in. */
function sameSlots(saved: CourseSession[], typed: SlotInput[]): boolean {
  if (saved.length !== typed.length) return false;
  const a = saved.map((s) => ({ ...s, startTime: hhmm(s.startTime), endTime: hhmm(s.endTime) })).sort(bySlot);
  const b = [...typed].sort(bySlot);
  return a.every(
    (s, i) =>
      s.dayOfWeek === b[i].dayOfWeek &&
      s.startTime === b[i].startTime &&
      s.endTime === b[i].endTime &&
      s.roomId === (b[i].roomId ?? null),
  );
}

/**
 * A group's schedules: adding them, and changing them in the three ways the
 * design allows.
 *
 *  - An **upcoming** schedule has had nothing happen to it, so it can be
 *    rewritten or deleted freely. Nothing depends on it.
 *  - A **running** schedule keeps its past. A change ends this row the day
 *    before the chosen date and starts a new one, and lessons moved one by one
 *    stay where they were put.
 *  - An **ended** schedule is a record.
 *
 * Moving a single lesson is `CourseLessonsService`.
 */
@Injectable()
export class SchedulesService {
  private readonly schedules: TenantRepository<CourseSchedule>;
  private readonly sessions: TenantRepository<CourseSession>;
  private readonly lessons: TenantRepository<CourseLesson>;
  private readonly rooms: TenantRepository<Room>;
  private readonly teachers: TenantRepository<Teacher>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly clock: ClockService,
    private readonly clash: ScheduleClashService,
    private readonly groupDates: CentreGroupDatesService,
  ) {
    this.schedules = repos.forEntity(CourseSchedule);
    this.sessions = repos.forEntity(CourseSession);
    this.lessons = repos.forEntity(CourseLesson);
    this.rooms = repos.forEntity(Room);
    this.teachers = repos.forEntity(Teacher);
  }

  // ── Reading ───────────────────────────────────────────────────────────

  async list(course: Course): Promise<ScheduleListDto> {
    const today = this.clock.today();
    const [schedules, rows] = await Promise.all([
      this.schedules.find({ where: { courseId: course.id }, relations: RELATIONS, order: { startDate: 'ASC' } }),
      this.lessons.find({ where: { courseId: course.id } }),
    ]);
    return {
      today,
      schedules: schedules.map((schedule) => this.toDto(schedule, course, rows, today)),
    };
  }

  private async requireSchedule(course: Course, id: string): Promise<CourseSchedule> {
    const schedule = await this.schedules.findOne({ where: { id, courseId: course.id }, relations: RELATIONS });
    if (!schedule) throw new NotFoundException(msg('notFound.schedule'));
    return schedule;
  }

  private async dto(course: Course, id: string): Promise<ScheduleDto> {
    const schedule = await this.requireSchedule(course, id);
    const rows = await this.lessons.find({ where: { scheduleId: id } });
    return this.toDto(schedule, course, rows, this.clock.today());
  }

  private toDto(schedule: CourseSchedule, course: Course, allRows: CourseLesson[], today: DateOnly): ScheduleDto {
    const rows = allRows.filter((row) => row.scheduleId === schedule.id);
    const range = effectiveRange(schedule, course);
    const written = new Set(rows.map((row) => `${row.sessionId}|${row.originalDate}`));
    const until = range.to ?? addDays(today > range.from ? today : range.from, OPEN_ENDED_DAYS);

    const planned = schedule.sessions.flatMap((session) =>
      slotDates(session.dayOfWeek, range.from, until)
        .filter((date) => !written.has(`${session.id}|${date}`))
        .map((date) => ({ date, startTime: hhmm(session.startTime), endTime: hhmm(session.endTime) })),
    );

    const attended = rows.filter((row) => row.attendanceCompletedAt).map((row) => row.date);
    const status = scheduleStatus(schedule, course, today);

    return {
      id: schedule.id,
      courseId: schedule.courseId,
      courseName: course.name,
      teacherId: schedule.teacherId,
      teacherName: name(schedule.teacher),
      startDate: schedule.startDate,
      endDate: schedule.endDate,
      color: schedule.color,
      status,
      slots: [...schedule.sessions].sort(bySlot).map(toCourseSessionDto) as CourseSessionDto[],
      lessonCount: range.to === null ? null : planned.length + rows.length,
      heldCount:
        planned.filter((l) => l.date < today).length +
        rows.filter((row) => row.attendanceCompletedAt || row.date < today).length,
      nextLesson: this.next(planned, rows, today),
      lastAttendanceDate: attended.length ? attended.reduce((a, b) => (a > b ? a : b)) : null,
      deletable: rows.length === 0 && status !== 'ended',
      createdAt: schedule.createdAt.toISOString(),
    };
  }

  /** The next lesson still to happen. A lesson that has finished today does not count. */
  private next(
    planned: { date: DateOnly; startTime: string; endTime: string }[],
    rows: CourseLesson[],
    today: DateOnly,
  ): NextLessonDto | null {
    const now = currentTime(this.clock.timeZone);
    const coming = [
      ...planned,
      ...rows
        .filter((row) => !row.attendanceCompletedAt)
        .map((row) => ({ date: row.date, startTime: hhmm(row.startTime), endTime: hhmm(row.endTime) })),
    ]
      .filter((l) => l.date > today || (l.date === today && l.endTime > now))
      .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
    return coming[0] ? { date: coming[0].date, startTime: coming[0].startTime } : null;
  }

  // ── Rules every form has to pass ──────────────────────────────────────

  private async validate(
    course: Course,
    input: { startDate: DateOnly; endDate: DateOnly | null; teacherId: string | null; slots: SlotInput[] },
  ): Promise<void> {
    if (input.endDate && input.endDate < input.startDate) {
      throw new BadRequestException(msg('schedule.dateOrder'));
    }
    this.assertInsideGroup(course, input.startDate);
    this.assertNoOverlap(input.slots);
    if (input.teacherId && !(await this.teachers.exists({ id: input.teacherId }))) {
      throw new BadRequestException(msg('notFound.teacher'));
    }
    await this.assertRooms(course, input.slots);
  }

  /**
   * A schedule starts no earlier than its group. It may end whenever it likes:
   * the group's end is its last schedule's, so a schedule never runs past it.
   */
  private assertInsideGroup(course: Course, start: DateOnly): void {
    if (course.startDate !== null && start < course.startDate) {
      throw new BadRequestException(msg('schedule.outsideGroup', { from: dottedDate(course.startDate) }));
    }
  }

  /**
   * A group cannot be in two places at once.
   *
   * 15:00–16:30 and 16:00–17:30 on one day would both count as "live now", and
   * the camera button would have to pick one.
   */
  private assertNoOverlap(slots: SlotInput[]): void {
    for (const slot of slots) {
      if (slot.endTime <= slot.startTime) throw new BadRequestException(msg('session.times'));
    }
    const sorted = [...slots].sort(bySlot);
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].dayOfWeek === sorted[i - 1].dayOfWeek && sorted[i].startTime < sorted[i - 1].endTime) {
        throw new BadRequestException(msg('session.overlap'));
      }
    }
  }

  /**
   * A group's lessons stay in its own branch.
   *
   * The form only offers rooms from the right branch, but that is a convenience,
   * not a rule: without this a stale form could put Monday's lesson on the other
   * side of the city, and the camera button would then show somewhere nobody is.
   * A group with no branch has no branch to disagree with.
   */
  private async assertRooms(course: Course, slots: SlotInput[]): Promise<void> {
    const ids = [...new Set(slots.flatMap((slot) => (slot.roomId ? [slot.roomId] : [])))];
    if (ids.length === 0) return;
    const rooms = await this.rooms.find({ where: ids.map((id) => ({ id })) });
    if (rooms.length !== ids.length) throw new BadRequestException(msg('notFound.room'));
    if (!course.officeId) return;
    for (const room of rooms) {
      if (room.officeId !== course.officeId) {
        throw new BadRequestException(msg('session.roomNotInOffice', { room: room.name }));
      }
    }
  }

  /** The lowest colour no live schedule of this group uses, so colours stay distinct. */
  private async freeColour(course: Course): Promise<number> {
    const today = this.clock.today();
    const schedules = await this.schedules.find({ where: { courseId: course.id } });
    const used = new Set(
      schedules.filter((s) => scheduleStatus(s, course, today) !== 'ended').map((s) => s.color),
    );
    for (let colour = 0; colour < COLOURS; colour++) if (!used.has(colour)) return colour;
    return schedules.length % COLOURS;
  }

  private async writeSlots(course: Course, scheduleId: string, slots: SlotInput[]): Promise<void> {
    await this.sessions.save(
      slots.map((slot) =>
        this.sessions.create({
          courseId: course.id,
          scheduleId,
          dayOfWeek: slot.dayOfWeek as CourseSession['dayOfWeek'],
          startTime: slot.startTime,
          endTime: slot.endTime,
          roomId: slot.roomId ?? null,
        }),
      ),
    );
  }

  private summarize(candidates: Candidate[], openEnded: boolean): Omit<SchedulePreviewDto, 'conflicts'> {
    return {
      lessonCount: openEnded ? null : candidates.length,
      first: candidates[0]?.date ?? null,
      last: openEnded ? null : (candidates[candidates.length - 1]?.date ?? null),
      lessons: candidates.map(({ date, startTime, endTime }) => ({ date, startTime, endTime })),
    };
  }

  // ── Add and edit ──────────────────────────────────────────────────────

  /** What saving this form would produce. `editing` is the upcoming schedule being rewritten. */
  async preview(course: Course, dto: CreateScheduleDto, editing?: string): Promise<SchedulePreviewDto> {
    const input = { ...dto, endDate: dto.endDate ?? null, teacherId: dto.teacherId ?? null };
    await this.validate(course, input);
    const { candidates, openEnded } = this.clash.plan(course, input, input.teacherId, input.slots);
    const conflicts = await this.clash.conflicts(course.id, candidates, (l) => l.scheduleId === editing);
    return { ...this.summarize(candidates, openEnded), conflicts };
  }

  async create(course: Course, dto: CreateScheduleDto): Promise<ScheduleDto> {
    const input = { ...dto, endDate: dto.endDate ?? null, teacherId: dto.teacherId ?? null };
    await this.validate(course, input);
    await this.clash.lock();

    const { candidates } = this.clash.plan(course, input, input.teacherId, input.slots);
    if (candidates.length === 0) throw new BadRequestException(msg('schedule.noLessons'));
    this.clash.refuse(await this.clash.conflicts(course.id, candidates, () => false));

    const schedule = await this.schedules.save(
      this.schedules.create({
        courseId: course.id,
        teacherId: input.teacherId,
        startDate: input.startDate,
        endDate: input.endDate,
        color: await this.freeColour(course),
      }),
    );
    await this.writeSlots(course, schedule.id, input.slots);
    await this.groupDates.sync(course.id);
    return this.dto(course, schedule.id);
  }

  /** Only while it has not started. Nothing depends on it yet, so its slots are simply replaced. */
  async update(course: Course, id: string, dto: CreateScheduleDto): Promise<ScheduleDto> {
    const input = { ...dto, endDate: dto.endDate ?? null, teacherId: dto.teacherId ?? null };
    await this.validate(course, input);
    await this.clash.lock();

    const schedule = await this.requireSchedule(course, id);
    const started = scheduleStatus(schedule, course, this.clock.today()) !== 'upcoming';
    if (started || (await this.lessons.exists({ scheduleId: id }))) {
      throw new ConflictException(msg('schedule.started'));
    }

    const { candidates } = this.clash.plan(course, input, input.teacherId, input.slots);
    if (candidates.length === 0) throw new BadRequestException(msg('schedule.noLessons'));
    this.clash.refuse(await this.clash.conflicts(course.id, candidates, (l) => l.scheduleId === id));

    for (const session of schedule.sessions) await this.sessions.delete(session.id);
    await this.schedules.update(id, {
      teacherId: input.teacherId,
      startDate: input.startDate,
      endDate: input.endDate,
    } as Partial<CourseSchedule>);
    await this.writeSlots(course, id, input.slots);
    await this.groupDates.sync(course.id);
    return this.dto(course, id);
  }

  /**
   * Upcoming, or started by mistake with nothing recorded against it. Once a
   * lesson has attendance or was moved, the schedule is part of what happened.
   */
  async remove(course: Course, id: string): Promise<ScheduleDto> {
    await this.clash.lock();
    const dto = await this.dto(course, id);
    if (!dto.deletable) throw new ConflictException(msg('schedule.cannotDelete'));
    await this.schedules.delete(id);
    await this.groupDates.sync(course.id);
    return dto;
  }

  // ── Changing a running schedule ───────────────────────────────────────

  /** What a change would do, worked out from the same rows it would act on. */
  async previewChange(course: Course, id: string, dto: ChangeScheduleDto): Promise<ChangePreviewDto> {
    const schedule = await this.requireSchedule(course, id);
    const rows = await this.lessons.find({ where: { scheduleId: id } });
    const change = this.readChange(schedule, course, rows, dto);
    await this.validateChange(schedule, course, rows, dto, change);

    const { candidates, openEnded, ignoreFrom } = this.plannedChange(schedule, course, dto, change);
    const conflicts = await this.clash.conflicts(
      course.id,
      candidates,
      (l) => l.scheduleId === id && !l.moved && ignoreFrom !== null && l.originalDate >= ignoreFrom,
    );

    // The first date the old plan stops applying: the change's start, or the
    // day after a new end date when only the end moved. Null when nothing stops:
    // the schedule keeps running, or runs for longer.
    const newEnd = effectiveRange({ startDate: schedule.startDate, endDate: dto.endDate ?? null }, course).to;
    const cut = change.endOnly ? (newEnd === null ? null : addDays(newEnd, 1)) : dto.fromDate;
    const today = this.clock.today();
    const range = effectiveRange(schedule, course);
    const written = new Set(rows.map((row) => `${row.sessionId}|${row.originalDate}`));
    const limit = range.to ?? addDays(cut && cut > today ? cut : today, OPEN_ENDED_DAYS);
    const planned = schedule.sessions.flatMap((session) =>
      slotDates(session.dayOfWeek, range.from, limit).filter((date) => !written.has(`${session.id}|${date}`)),
    );
    const moved = cut ? rows.filter((row) => row.movedAt && row.date >= cut && !row.attendanceCompletedAt) : [];
    const keptUntil = cut ?? today;

    return {
      ...this.summarize(candidates, openEnded),
      conflicts,
      keptCount: planned.filter((date) => date < keptUntil).length + rows.length - moved.length,
      removedCount: cut === null ? 0 : range.to === null ? null : planned.filter((date) => date >= cut).length,
      movedKept: moved.map((row) => row.date).sort(),
      minFromDate: change.minFromDate,
    };
  }

  async change(course: Course, id: string, dto: ChangeScheduleDto): Promise<ScheduleDto> {
    await this.clash.lock();
    const schedule = await this.requireSchedule(course, id);
    const rows = await this.lessons.find({ where: { scheduleId: id } });
    const change = this.readChange(schedule, course, rows, dto);
    await this.validateChange(schedule, course, rows, dto, change);

    const { candidates, ignoreFrom } = this.plannedChange(schedule, course, dto, change);
    this.clash.refuse(
      await this.clash.conflicts(
        course.id,
        candidates,
        (l) => l.scheduleId === id && !l.moved && ignoreFrom !== null && l.originalDate >= ignoreFrom,
      ),
    );

    // Same teacher and lessons: only the end moved, and no new version is needed.
    if (change.endOnly) {
      await this.schedules.update(id, { endDate: dto.endDate ?? null } as Partial<CourseSchedule>);
      await this.groupDates.sync(course.id);
      return this.dto(course, id);
    }

    if (candidates.length === 0) throw new BadRequestException(msg('schedule.noLessons'));
    await this.schedules.update(id, { endDate: addDays(dto.fromDate, -1) } as Partial<CourseSchedule>);
    const next = await this.schedules.save(
      this.schedules.create({
        courseId: course.id,
        teacherId: dto.teacherId ?? null,
        startDate: dto.fromDate,
        endDate: dto.endDate ?? null,
        color: schedule.color,
      }),
    );
    await this.writeSlots(course, next.id, dto.slots);
    await this.groupDates.sync(course.id);
    return this.dto(course, next.id);
  }

  private readChange(schedule: CourseSchedule, course: Course, rows: CourseLesson[], dto: ChangeScheduleDto) {
    const attended = rows.filter((row) => row.attendanceCompletedAt).map((row) => row.date);
    const lastAttendance = attended.length ? attended.reduce((a, b) => (a > b ? a : b)) : null;
    const afterAttendance = lastAttendance ? addDays(lastAttendance, 1) : null;
    const minFromDate =
      afterAttendance && afterAttendance > schedule.startDate ? afterAttendance : schedule.startDate;
    const endOnly = (dto.teacherId ?? null) === schedule.teacherId && sameSlots(schedule.sessions, dto.slots);
    return { lastAttendance, minFromDate, endOnly };
  }

  private async validateChange(
    schedule: CourseSchedule,
    course: Course,
    rows: CourseLesson[],
    dto: ChangeScheduleDto,
    change: ReturnType<SchedulesService['readChange']>,
  ): Promise<void> {
    if (scheduleStatus(schedule, course, this.clock.today()) !== 'running') {
      throw new ConflictException(msg('schedule.notRunning'));
    }
    const endDate = dto.endDate ?? null;

    if (change.endOnly) {
      if (endDate && change.lastAttendance && endDate < change.lastAttendance) {
        throw new BadRequestException(msg('schedule.changeBeforeAttendance', { date: dottedDate(change.lastAttendance) }));
      }
      if (endDate && endDate < addDays(schedule.startDate, -1)) throw new BadRequestException(msg('schedule.dateOrder'));
      return;
    }

    if (dto.fromDate < change.minFromDate) {
      throw new BadRequestException(
        change.lastAttendance && dto.fromDate <= change.lastAttendance
          ? msg('schedule.changeBeforeAttendance', { date: dottedDate(change.lastAttendance) })
          : msg('schedule.changeOutside'),
      );
    }
    const oldEnd = effectiveRange(schedule, course).to;
    if (oldEnd !== null && dto.fromDate > oldEnd) throw new BadRequestException(msg('schedule.changeOutside'));
    await this.validate(course, {
      startDate: dto.fromDate,
      endDate,
      teacherId: dto.teacherId ?? null,
      slots: dto.slots,
    });
  }

  /**
   * The lessons a change would add, and from which date the old plan's lessons
   * stop mattering. Shortening a schedule adds nothing, and extending one only
   * adds the stretch beyond its old end.
   */
  private plannedChange(
    schedule: CourseSchedule,
    course: Course,
    dto: ChangeScheduleDto,
    change: ReturnType<SchedulesService['readChange']>,
  ): { candidates: Candidate[]; openEnded: boolean; ignoreFrom: DateOnly | null } {
    if (!change.endOnly) {
      const planned = this.clash.plan(
        course,
        { startDate: dto.fromDate, endDate: dto.endDate ?? null },
        dto.teacherId ?? null,
        dto.slots,
      );
      return { ...planned, ignoreFrom: dto.fromDate };
    }

    const oldEnd = effectiveRange(schedule, course).to;
    const newEnd = effectiveRange({ startDate: schedule.startDate, endDate: dto.endDate ?? null }, course).to;
    const extends_ = oldEnd !== null && (newEnd === null || newEnd > oldEnd);
    if (!extends_) return { candidates: [], openEnded: false, ignoreFrom: null };
    const planned = this.clash.plan(
      course,
      { startDate: addDays(oldEnd, 1), endDate: dto.endDate ?? null },
      dto.teacherId ?? null,
      dto.slots,
    );
    return { ...planned, ignoreFrom: null };
  }
}
