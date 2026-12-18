import type { DateOnly, MonthKey, Timestamp } from './common';
import type { AttendanceStatus, BillingType } from './enums';
import type { LessonGradingDto, LessonGradingInput } from './grading';
import type { CentreLessonTypeDto } from './lesson-types';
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

/** Which rule a proposed lesson breaks. */
export const SCHEDULE_CONFLICT_KINDS = ['teacher', 'room', 'group'] as const;
export type ScheduleConflictKind = (typeof SCHEDULE_CONFLICT_KINDS)[number];

export interface ScheduleConflictDto {
  kind: ScheduleConflictKind;
  date: DateOnly;
  startTime: string;
  endTime: string;
  /** The other group. */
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
  /**
   * A missed lesson in a Kunlik group: true "to'lanadi", false "to'lanmaydi"
   * (its price comes off the month). Null for anyone who came.
   */
  charged: boolean | null;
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
  /**
   * How this group bills now: `daily` when the centre bills Kunlik and the
   * group has lesson days, which is when a missed lesson shows To'lanadi /
   * To'lanmaydi.
   */
  billingType: BillingType;
  /** Whether this person may switch it: staff with `groups.attendance`, never a teacher account. */
  canCharge: boolean;
  /**
   * When the lesson's register closes for teacher accounts, `HH:MM` on its date:
   * `21:00` (`ATTENDANCE_CLOSES_AT`), or `24:00` for a lesson that starts at
   * 21:00 or later. Added 2026-12-12; absent from older servers.
   */
  attendanceClosesAt?: string;
  /**
   * True when this account can no longer take or change the lesson's
   * attendance: a teacher account, after the register closed. The director and
   * staff are never closed out. Saving then answers 403 `attendance.closed`.
   */
  attendanceClosed?: boolean;
  /**
   * In the group that day but stopped for an unpaid fee, so not on the
   * register: they are not in `students`, and saving a mark for one answers 400
   * `attendance.studentStopped`. A student marked in this lesson before being
   * stopped stays in `students` and is not here. Shown as names that cannot be
   * marked. Added 2026-12-14; absent from older servers.
   */
  stoppedStudents?: StoppedStudentDto[];
  /**
   * The categories this lesson is graded by, in the order they were put on,
   * with the grades given. Empty when it is not graded. Only students who came
   * or were late have one. Added 2026-12-18; absent from older servers.
   */
  grading?: LessonGradingDto[];
  /**
   * What kind of lesson it is: the centre's default (Dars) until another type
   * is saved with the attendance. Added 2026-12-18; absent from older servers.
   */
  lessonType?: CentreLessonTypeDto;
}

/** Someone who cannot be marked in a lesson: their name, and nothing about money. */
export interface StoppedStudentDto {
  studentId: string;
  fullName: string;
}

export interface LessonAttendanceInput {
  /**
   * `charged` is read only from someone who may switch it, and only on a
   * missed lesson in a Kunlik group; otherwise the default applies (Kelmadi
   * to'lanadi, Sababli to'lanmaydi).
   */
  entries: { studentId: string; status: AttendanceStatus; reason?: string | null; charged?: boolean | null }[];
  /**
   * Every category on the lesson with every grade, replacing what was there;
   * `[]` takes them all off. **Left out, the lesson's categories and grades stay
   * as they are**, except that a student now absent or excused loses theirs: a
   * client that knows nothing about grading clears nothing. Added 2026-12-18.
   */
  grading?: LessonGradingInput[];
  /**
   * The lesson's type, by its id. **Left out, the type stays as it is**, so a
   * client that knows nothing about types never turns an exam back into an
   * ordinary lesson. Added 2026-12-18.
   */
  lessonTypeId?: string;
}

/** Switch one missed lesson between to'lanadi and to'lanmaydi, without retaking the register. */
export interface LessonChargeInput {
  studentId: string;
  charged: boolean;
}

/** One lesson on a course centre student's own calendar. */
export interface StudentLessonDto {
  sessionId: string;
  originalDate: DateOnly;
  date: DateOnly;
  startTime: string;
  endTime: string;
  color: number;
  /** Their mark, or null when the register has not been taken (or the lesson is still to come). */
  status: AttendanceStatus | null;
  reason: string | null;
  charged: boolean | null;
  /**
   * True on a lesson up to today with no mark because the student was stopped
   * in this group that day for an unpaid fee. Added 2026-12-14; absent from
   * older servers.
   */
  stopped?: boolean;
}

/** A course centre student's lessons in one month, group by group, while they were in it. */
export interface StudentLessonsDto {
  month: MonthKey;
  today: DateOnly;
  /** Whether the reader may switch a missed lesson between to'lanadi and to'lanmaydi. */
  canCharge: boolean;
  groups: {
    courseId: string;
    courseName: string;
    /** As on `LessonDetailDto`: `daily` only under Kunlik with lesson days. */
    billingType: BillingType;
    lessons: StudentLessonDto[];
  }[];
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
  /** As on `LessonDetailDto`: the teacher can no longer mark this lesson. Added 2026-12-12. */
  attendanceClosed?: boolean;
  /** As on `LessonDetailDto`. Added 2026-12-12. */
  attendanceClosesAt?: string;
}

export interface MyLessonsDto {
  today: DateOnly;
  fullName: string;
  lessons: MyLessonDto[];
  groups: MyGroupDto[];
}

// ── Attendance discipline (course centres; the owner's decisions of 2026-12-12) ──

/**
 * At this time (`APP_TIMEZONE`) every teacher with lessons today is told that
 * attendance closes at `ATTENDANCE_CLOSES_AT`. Fixed for every centre.
 */
export const ATTENDANCE_EVENING_AT = '20:30';

/**
 * A day's registers close for teacher accounts, the parents' tables go out and
 * the director hears of skipped lessons. Fixed for every centre. A lesson that
 * starts at this time or later closes at the end of its day instead.
 */
export const ATTENDANCE_CLOSES_AT = '21:00';

/** Minutes after a lesson ends before its teacher is reminded. */
export const ATTENDANCE_REMIND_AFTER_MINUTES = 10;
