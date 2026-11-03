import { ConflictException, Injectable } from '@nestjs/common';
import type { DateOnly, ScheduleConflictDto } from '@edu/contracts';
import { msg } from '../../common/i18n';
import { TenantContext } from '../../common/tenant/tenant-context';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import { AcademicYear, Course, Lesson, Room, Teacher } from '../../database/entities';
import { addDays, isoWeekday } from '../school/school.dates';
import { className } from '../school/school.serializers';
import { LessonCalendarService, type Occurrence } from './lesson-calendar.service';
import { OPEN_ENDED_DAYS, dottedDate, effectiveRange, hhmm, slotDates, timesOverlap } from './lesson-dates';

/** A lesson somebody wants to create or put somewhere. */
export interface Candidate {
  date: DateOnly;
  startTime: string;
  endTime: string;
  teacherId: string | null;
  roomId: string | null;
}

/** One weekly row of a form. */
export interface SlotInput {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  roomId?: string | null;
}

/** A long report helps nobody: the first few say what is wrong. */
const MAX_CONFLICTS = 5;

/**
 * Whether a lesson can go where somebody wants to put it.
 *
 * A teacher or a room is never in two groups at once, and a group never has two
 * lessons at once. In a private school a teacher's class timetable counts too,
 * since they cannot be in 7-A and in a group at the same hour.
 *
 * There is one check for every path that writes a lesson — add, edit, move and
 * change — and it runs under `lock()`, so two people saving at the same moment
 * cannot both pass. A unique index cannot express this: the clash is about
 * overlapping times on computed dates.
 */
@Injectable()
export class ScheduleClashService {
  private readonly rooms: TenantRepository<Room>;
  private readonly teachers: TenantRepository<Teacher>;
  private readonly timetable: TenantRepository<Lesson>;
  private readonly years: TenantRepository<AcademicYear>;
  private readonly courses: TenantRepository<Course>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly calendar: LessonCalendarService,
    private readonly tenant: TenantContext,
  ) {
    this.rooms = repos.forEntity(Room);
    this.teachers = repos.forEntity(Teacher);
    this.timetable = repos.forEntity(Lesson);
    this.years = repos.forEntity(AcademicYear);
    this.courses = repos.forEntity(Course);
  }

  /**
   * Serialize every schedule and attendance write in this organization until
   * the transaction ends. These are rare and quick, and one lock per
   * organization means a change that reads attendance cannot race a register
   * being saved. The manager in context is the request's own transaction.
   */
  async lock(): Promise<void> {
    const key = `course_schedules:${this.tenant.requireOrganizationId()}`;
    await this.courses.unsafeRepository.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [key]);
  }

  /** The lessons a weekly pattern produces, cut to the group's dates. */
  plan(
    course: Course,
    dates: { startDate: DateOnly; endDate: DateOnly | null },
    teacherId: string | null,
    slots: SlotInput[],
  ): { candidates: Candidate[]; openEnded: boolean } {
    const range = effectiveRange(dates, course);
    const openEnded = range.to === null;
    const to = range.to ?? addDays(range.from, OPEN_ENDED_DAYS);
    const candidates = slots
      .flatMap((slot) =>
        slotDates(slot.dayOfWeek, range.from, to).map((date) => ({
          date,
          startTime: slot.startTime,
          endTime: slot.endTime,
          teacherId,
          roomId: slot.roomId ?? null,
        })),
      )
      .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
    return { candidates, openEnded };
  }

  /**
   * What these lessons would collide with.
   *
   * `ignore` says which existing lessons are going away in the same change, so
   * a schedule being rewritten does not clash with its own old self.
   */
  async conflicts(
    courseId: string,
    candidates: Candidate[],
    ignore: (lesson: Occurrence) => boolean,
  ): Promise<ScheduleConflictDto[]> {
    if (candidates.length === 0) return [];

    const dates = candidates.map((c) => c.date);
    const from = dates.reduce((a, b) => (a < b ? a : b));
    const to = dates.reduce((a, b) => (a > b ? a : b));
    const { lessons } = await this.calendar.between(from, to);

    const byDate = new Map<DateOnly, Occurrence[]>();
    for (const lesson of lessons) {
      // A group someone switched off is not teaching, and would otherwise hold
      // its teacher and room forever, on a schedule nobody is looking at.
      if (ignore(lesson) || !lesson.courseActive) continue;
      byDate.set(lesson.date, [...(byDate.get(lesson.date) ?? []), lesson]);
    }

    const roomIds = [...new Set(candidates.flatMap((c) => (c.roomId ? [c.roomId] : [])))];
    const teacherIds = [...new Set(candidates.flatMap((c) => (c.teacherId ? [c.teacherId] : [])))];
    const [rooms, teachers] = await Promise.all([
      roomIds.length ? this.rooms.find({ where: roomIds.map((id) => ({ id })) }) : [],
      teacherIds.length ? this.teachers.find({ where: teacherIds.map((id) => ({ id })) }) : [],
    ]);
    const roomName = new Map(rooms.map((r) => [r.id, r.name]));
    const teacherName = new Map(teachers.map((t) => [t.id, `${t.firstName} ${t.lastName}`.trim()]));

    const found: ScheduleConflictDto[] = [];
    const seen = new Set<string>();
    const report = (conflict: ScheduleConflictDto) => {
      // One line per kind and other group: the same clash every Monday for a
      // year is one problem, and the earliest date is the useful one.
      const key = `${conflict.kind}|${conflict.otherName ?? ''}`;
      if (seen.has(key) || found.length >= MAX_CONFLICTS) return;
      seen.add(key);
      found.push(conflict);
    };

    for (const candidate of candidates) {
      if (found.length >= MAX_CONFLICTS) break;
      for (const other of byDate.get(candidate.date) ?? []) {
        if (!timesOverlap(candidate, other)) continue;
        const at = {
          date: candidate.date,
          startTime: candidate.startTime,
          endTime: candidate.endTime,
          otherName: other.courseName,
        };
        if (other.courseId === courseId) {
          report({ ...at, kind: 'group', teacherName: null, roomName: null });
          continue;
        }
        if (candidate.teacherId && other.teacherId === candidate.teacherId) {
          report({ ...at, kind: 'teacher', teacherName: teacherName.get(candidate.teacherId) ?? null, roomName: null });
        }
        if (candidate.roomId && other.roomId === candidate.roomId) {
          report({ ...at, kind: 'room', teacherName: null, roomName: roomName.get(candidate.roomId) ?? null });
        }
      }
    }

    await this.addTimetableClashes(candidates, teacherIds, teacherName, report);
    return found.sort((a, b) => a.date.localeCompare(b.date));
  }

  /** A school teacher's class timetable, which repeats weekly inside its academic year. */
  private async addTimetableClashes(
    candidates: Candidate[],
    teacherIds: string[],
    teacherName: Map<string, string>,
    report: (conflict: ScheduleConflictDto) => void,
  ): Promise<void> {
    if (teacherIds.length === 0 || this.tenant.orgType !== 'private_school') return;

    const entries = await this.timetable.find({
      where: teacherIds.map((teacherId) => ({ teacherId })),
      relations: { timeSlot: true, schoolClass: true },
    });
    if (entries.length === 0) return;
    const years = new Map((await this.years.find()).map((y) => [y.id, y]));

    for (const candidate of candidates) {
      const weekday = isoWeekday(candidate.date);
      for (const entry of entries) {
        if (entry.teacherId !== candidate.teacherId || entry.dayOfWeek !== weekday) continue;
        const year = years.get(entry.academicYearId);
        if (!year || candidate.date < year.startDate || candidate.date > year.endDate) continue;
        const slot = { startTime: hhmm(entry.timeSlot.startTime), endTime: hhmm(entry.timeSlot.endTime) };
        if (!timesOverlap(candidate, slot)) continue;
        report({
          kind: 'class',
          date: candidate.date,
          startTime: candidate.startTime,
          endTime: candidate.endTime,
          otherName: className(entry.schoolClass),
          teacherName: entry.teacherId ? (teacherName.get(entry.teacherId) ?? null) : null,
          roomName: null,
        });
      }
    }
  }

  /**
   * The other direction: a class timetable cell must not land on a teacher's
   * group lesson. Checked from today on, since the timetable only says what
   * happens from now.
   */
  async refuseIfTeacherBusy(
    teacherId: string,
    dayOfWeek: number,
    time: { startTime: string; endTime: string },
    from: DateOnly,
    to: DateOnly,
  ): Promise<void> {
    const candidates = slotDates(dayOfWeek, from, to).map((date) => ({
      date,
      startTime: hhmm(time.startTime),
      endTime: hhmm(time.endTime),
      teacherId,
      roomId: null,
    }));
    const found = await this.conflicts('', candidates, () => false);
    this.refuse(found.filter((conflict) => conflict.kind === 'teacher'));
  }

  /** Refuse with the first clash, in the caller's language. */
  refuse(conflicts: ScheduleConflictDto[]): void {
    const first = conflicts[0];
    if (!first) return;
    const params = {
      date: dottedDate(first.date),
      time: first.startTime,
      group: first.otherName ?? '',
      teacher: first.teacherName ?? '',
      room: first.roomName ?? '',
    };
    throw new ConflictException(msg(`schedule.clash.${first.kind}`, params));
  }
}
