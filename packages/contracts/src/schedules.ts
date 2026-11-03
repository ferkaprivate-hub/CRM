import type { DateOnly, Timestamp } from './common';
import type { AttendanceStatus } from './enums';
import type { AttendanceChangeDto } from './school';
import type { CourseSessionDto, CourseSessionInput } from './rooms';

/**
 * A group's schedules, the dated lessons they produce, and attendance on them.
 *
 * A schedule is a teacher, a date range and weekly slots; a group may run
 * several at once. A lesson is one slot on one date, identified on the wire by
 * `(sessionId, originalDate)` — the date the plan put it on. That pair stays
 * the same when the lesson moves, and exists before anything has been saved
 * about the lesson, so a screen never has to ask whether a row has been
 * written yet.
 */

/**
 * Derived on every read from the dates and today, never stored: a schedule
 * becomes `running` on its start date with nothing having to happen.
 */
export const SCHEDULE_STATUSES = ['upcoming', 'running', 'ended'] as const;
export type ScheduleStatus = (typeof SCHEDULE_STATUSES)[number];

export interface NextLessonDto {
  date: DateOnly;
  startTime: string;
}

export interface ScheduleDto {
  id: string;
  courseId: string;
  courseName: string;
  teacherId: string | null;
  teacherName: string | null;
  startDate: DateOnly;
  /** Null runs until the group ends, or indefinitely if the group has no end. */
  endDate: DateOnly | null;
  /** Index into the palette the interface draws schedules from. */
  color: number;
  status: ScheduleStatus;
  slots: CourseSessionDto[];
  /** Null when the schedule has no end, so its lessons cannot be counted. */
  lessonCount: number | null;
  heldCount: number;
  nextLesson: NextLessonDto | null;
  /** The last date with attendance on it; a whole-schedule change must start after it. */
  lastAttendanceDate: DateOnly | null;
  /** Upcoming, or running with nothing recorded against it yet. */
  deletable: boolean;
  createdAt: Timestamp;
}

export interface ScheduleListDto {
  /** The organization's today, so no screen has to trust the browser's clock. */
  today: DateOnly;
  schedules: ScheduleDto[];
}

export interface CreateScheduleDto {
  teacherId?: string | null;
  startDate: DateOnly;
  endDate?: DateOnly | null;
  slots: CourseSessionInput[];
}

/** Same fields: an upcoming schedule can be rewritten freely. */
export type UpdateScheduleDto = CreateScheduleDto;

export interface ChangeScheduleDto {
  /** The first date the new days, hours, rooms and teacher apply. */
  fromDate: DateOnly;
  teacherId?: string | null;
  endDate?: DateOnly | null;
  slots: CourseSessionInput[];
}

/** Which rule a proposed lesson breaks. `class` is a school teacher's timetable. */
export const SCHEDULE_CONFLICT_KINDS = ['teacher', 'room', 'group', 'class'] as const;
export type ScheduleConflictKind = (typeof SCHEDULE_CONFLICT_KINDS)[number];

export interface ScheduleConflictDto {
  kind: ScheduleConflictKind;
  date: DateOnly;
  startTime: string;
  endTime: string;
  /** The other group, or the class for `kind: 'class'`. */
  otherName: string | null;
  teacherName: string | null;
  roomName: string | null;
}

export interface PlannedLessonDto {
  date: DateOnly;
  startTime: string;
  endTime: string;
}

/** What saving this form would produce, asked while it is being filled in. */
export interface SchedulePreviewDto {
  /** Null when the schedule has no end. */
  lessonCount: number | null;
  first: DateOnly | null;
  last: DateOnly | null;
  /** The lessons themselves, up to a year's worth, for the preview calendar. */
  lessons: PlannedLessonDto[];
  conflicts: ScheduleConflictDto[];
}

/** What a whole-schedule change would do, before anyone commits to it. */
export interface ChangePreviewDto extends SchedulePreviewDto {
  /** Lessons before the date, which stay exactly as they happened. */
  keptCount: number;
  /** Planned lessons from the date on, which go away. Null if the old one had no end to count to. */
  removedCount: number | null;
  /** Lessons moved one by one, which stay where they were put. */
  movedKept: DateOnly[];
  /** The earliest date the change may start. */
  minFromDate: DateOnly;
}

export interface MoveLessonInput {
  date: DateOnly;
  startTime: string;
  endTime: string;
  roomId?: string | null;
  teacherId?: string | null;
  reason?: string | null;
}

export interface MoveCheckDto {
  conflicts: ScheduleConflictDto[];
}

// ── The calendar ────────────────────────────────────────────────────────────

/**
 * Where a lesson stands today.
 *
 *  - `taken`: attendance was saved.
 *  - `notTaken`: its date has passed and nobody marked it.
 *  - `today`, `upcoming`: still to come, or happening today.
 *  - `unrecorded`: its date passed before this schedule existed, so nobody
 *    could have marked it and it is not reported as missing.
 */
export const LESSON_STATES = ['taken', 'notTaken', 'today', 'upcoming', 'unrecorded'] as const;
export type LessonState = (typeof LESSON_STATES)[number];

export interface AttendanceCountsDto {
  present: number;
  late: number;
  absent: number;
  excused: number;
  total: number;
}

export interface CalendarLessonDto {
  sessionId: string;
  scheduleId: string;
  /** The date the plan put it on: half of the lesson's identity. */
  originalDate: DateOnly;
  /** The date it actually falls on. */
  date: DateOnly;
  color: number;
  startTime: string;
  endTime: string;
  roomId: string | null;
  roomName: string | null;
  teacherId: string | null;
  teacherName: string | null;
  state: LessonState;
  attendance: AttendanceCountsDto | null;
  /** Date, time, room or teacher differ from the plan. */
  moved: boolean;
  reason: string | null;
}

/** A date a lesson left, drawn crossed out and pointing at where it went. */
export interface MovedAwayDto {
  sessionId: string;
  scheduleId: string;
  originalDate: DateOnly;
  movedTo: DateOnly;
  color: number;
}

export interface CalendarSummaryDto {
  lessons: number;
  held: number;
  notTaken: number;
  /** Came (late included) as a share of everyone marked. Null with nothing marked. */
  attendancePercent: number | null;
}

export interface CalendarMonthDto {
  /** `YYYY-MM`. */
  month: string;
  today: DateOnly;
  /** How far the arrows go; both null when the group has no schedule at all. */
  firstMonth: string | null;
  lastMonth: string | null;
  lessons: CalendarLessonDto[];
  movedAway: MovedAwayDto[];
  summary: CalendarSummaryDto;
}

// ── One lesson, open ────────────────────────────────────────────────────────

export interface LessonStudentDto {
  studentId: string;
  fullName: string;
  /** Null until attendance is saved. */
  status: AttendanceStatus | null;
  reason: string | null;
}

export interface LessonDetailDto {
  today: DateOnly;
  courseId: string;
  courseName: string;
  lesson: CalendarLessonDto;
  scheduleStatus: ScheduleStatus;
  students: LessonStudentDto[];
  recordedAt: Timestamp | null;
  recordedByName: string | null;
}

export interface LessonAttendanceInput {
  entries: { studentId: string; status: AttendanceStatus; reason?: string | null }[];
}

export interface SaveLessonAttendanceResultDto {
  lesson: LessonDetailDto;
  changes: AttendanceChangeDto[];
}

// ── A teacher's own page ────────────────────────────────────────────────────

export interface MyGroupDto {
  id: string;
  name: string;
  studentCount: number;
}

export interface MyLessonDto extends CalendarLessonDto {
  courseId: string;
  courseName: string;
}

export interface MyLessonsDto {
  today: DateOnly;
  fullName: string;
  lessons: MyLessonDto[];
  groups: MyGroupDto[];
}
