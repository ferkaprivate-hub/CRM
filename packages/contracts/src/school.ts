import type { DateOnly, Timestamp } from './common';
import type {
  AcademicYearStatus,
  AttendanceStatus,
  BuiltinLessonType,
  ClassEndReason,
  LessonSessionStatus,
  OverallResult,
  PeriodType,
  StudentStatus,
  Weekday,
} from './enums';

/**
 * Private-school academic records: academic years, classes, curriculum, the
 * timetable, grades and the Tabel.
 *
 * One rule runs through all of it: academic history is never overwritten. A
 * student changing class ends one membership and starts another; a student
 * leaving keeps every grade; a Tabel stores exactly what it printed.
 */

// ── Academic years & grading periods ────────────────────────────────────────

export interface GradingPeriodDto {
  id: string;
  academicYearId: string;
  /** `Q1`…`Q4` or `S1`/`S2`; the client translates it for display. */
  name: string;
  sequence: number;
  startDate: DateOnly;
  endDate: DateOnly;
  /** A locked period's grades cannot be changed by anyone until unlocked. */
  locked: boolean;
  lockedAt: Timestamp | null;
}

export interface AcademicYearDto {
  id: string;
  name: string;
  startDate: DateOnly;
  endDate: DateOnly;
  periodType: PeriodType;
  status: AcademicYearStatus;
  periods: GradingPeriodDto[];
  createdAt: Timestamp;
}

export interface CreateAcademicYearDto {
  name: string;
  startDate: DateOnly;
  endDate: DateOnly;
  periodType: PeriodType;
  status?: AcademicYearStatus;
}

export interface UpdateAcademicYearDto {
  name?: string;
  startDate?: DateOnly;
  endDate?: DateOnly;
  status?: AcademicYearStatus;
}

export interface UpdateGradingPeriodDto {
  startDate?: DateOnly;
  endDate?: DateOnly;
  locked?: boolean;
}

// ── School configuration ────────────────────────────────────────────────────

export interface TimeSlotDto {
  id: string;
  lessonNumber: number;
  /** `HH:MM`, 24-hour. */
  startTime: string;
  endTime: string;
}

export interface CreateTimeSlotDto {
  lessonNumber: number;
  startTime: string;
  endTime: string;
}

export type UpdateTimeSlotDto = Partial<CreateTimeSlotDto>;

export interface SchoolSettingsDto {
  workingDays: Weekday[];
}

export interface SubjectDto {
  id: string;
  name: string;
  archived: boolean;
}

export interface CreateSubjectDto {
  name: string;
}

export interface UpdateSubjectDto {
  name?: string;
  archived?: boolean;
}

/**
 * A kind of lesson: a plain lesson, a control work, a laboratory. Each school
 * keeps its own list; the curriculum picks one per subject, the timetable and
 * every lesson session inherit it, and a mark carries the type it was given
 * under. The six created with the school carry a `code` and are translated;
 * a school's own additions have none and show as typed.
 */
export interface LessonTypeDto {
  id: string;
  code: BuiltinLessonType | null;
  name: string;
  sequence: number;
  archived: boolean;
}

export interface CreateLessonTypeDto {
  name: string;
}

export interface UpdateLessonTypeDto {
  name?: string;
  sequence?: number;
  archived?: boolean;
}

/** The three fields every row carrying a lesson type repeats. */
export interface LessonTypeRef {
  lessonTypeId: string | null;
  lessonTypeCode: BuiltinLessonType | null;
  lessonTypeName: string | null;
}

// ── Classes & membership ────────────────────────────────────────────────────

export interface SchoolClassDto {
  id: string;
  academicYearId: string;
  academicYearName: string;
  gradeLevel: number;
  section: string;
  /** `7-A` — derived, never stored separately from grade and section. */
  name: string;
  classTeacherId: string | null;
  classTeacherName: string | null;
  /** The group this class belongs to, chosen in the timetable screen. */
  courseId: string | null;
  courseName: string | null;
  studentCount: number;
  createdAt: Timestamp;
}

export interface SetClassGroupDto {
  courseId: string | null;
}

export interface CreateSchoolClassDto {
  academicYearId: string;
  gradeLevel: number;
  section: string;
  classTeacherId?: string | null;
}

export interface UpdateSchoolClassDto {
  section?: string;
  classTeacherId?: string | null;
}

/** A student currently in a class. */
export interface ClassMemberDto {
  historyId: string;
  studentId: string;
  fullName: string;
  studentNumber: number;
  status: StudentStatus;
  startDate: DateOnly;
}

/** One stretch of a student's time in a class. `endDate` null = current. */
export interface ClassHistoryDto {
  id: string;
  studentId: string;
  classId: string;
  className: string;
  academicYearId: string;
  academicYearName: string;
  gradeLevel: number;
  startDate: DateOnly;
  endDate: DateOnly | null;
  endReason: ClassEndReason | null;
}

export interface AddClassStudentsDto {
  studentIds: string[];
  startDate: DateOnly;
}

/** Move a student to another class of the same academic year. */
export interface TransferStudentDto {
  toClassId: string;
  date: DateOnly;
}

/** The student leaves the school on `date`. History and grades are kept. */
export interface RemoveFromSchoolDto {
  date: DateOnly;
  reason?: string | null;
  destinationSchool?: string | null;
}

export interface StudentExitDto {
  id: string;
  studentId: string;
  exitDate: DateOnly;
  reason: string | null;
  destinationSchool: string | null;
  createdAt: Timestamp;
}

// ── Curriculum & teacher assignments ────────────────────────────────────────

export interface CurriculumAssignmentDto {
  assignmentId: string;
  classId: string;
  className: string;
  teacherId: string | null;
  teacherName: string | null;
  /** Lessons of this subject in this class's timetable. */
  scheduledCount: number;
}

export interface CurriculumItemDto extends LessonTypeRef {
  id: string;
  academicYearId: string;
  gradeLevel: number;
  subjectId: string;
  subjectName: string;
  weeklyHours: number;
  archived: boolean;
  assignments: CurriculumAssignmentDto[];
}

export interface CreateCurriculumDto {
  academicYearId: string;
  gradeLevel: number;
  /** An existing subject, or… */
  subjectId?: string;
  /** …a new one created on the spot. */
  subjectName?: string;
  weeklyHours: number;
  classIds: string[];
  teacherId?: string | null;
  /** Defaults to the school's plain "Lesson" type. */
  lessonTypeId?: string | null;
}

export interface UpdateCurriculumDto {
  weeklyHours?: number;
  classIds?: string[];
  /** Applied to every selected class; a class can be changed alone afterwards. */
  teacherId?: string | null;
  lessonTypeId?: string | null;
  archived?: boolean;
}

export interface CopyCurriculumDto {
  fromAcademicYearId: string;
  toAcademicYearId: string;
  /**
   * Teachers and class assignments change year to year, so copying them is
   * opt-in; subjects and weekly hours always come across.
   */
  includeAssignments: boolean;
}

export interface CopyCurriculumResultDto {
  created: number;
  skipped: number;
}

/** A subject as one class sees it. */
export interface ClassSubjectDto extends LessonTypeRef {
  assignmentId: string;
  subjectId: string;
  subjectName: string;
  teacherId: string | null;
  teacherName: string | null;
  weeklyHours: number;
  scheduledCount: number;
}

export interface UpdateAssignmentDto {
  teacherId: string | null;
}

// ── Timetable ───────────────────────────────────────────────────────────────

export interface LessonDto extends LessonTypeRef {
  id: string;
  academicYearId: string;
  classId: string;
  className: string;
  subjectId: string;
  subjectName: string;
  teacherId: string | null;
  teacherName: string | null;
  timeSlotId: string;
  dayOfWeek: Weekday;
  room: string | null;
}

export interface CreateLessonDto {
  classId: string;
  subjectId: string;
  timeSlotId: string;
  dayOfWeek: Weekday;
  room?: string | null;
  /** Defaults to the teacher assigned to this subject in this class. */
  teacherId?: string | null;
  /** Defaults to the type the curriculum gives this subject. */
  lessonTypeId?: string | null;
}

export type UpdateLessonDto = Partial<Omit<CreateLessonDto, 'classId'>>;

/**
 * Another lesson already in the same room at the same time. Rooms are free
 * text, and schools genuinely share and split them, so this is shown as a
 * warning before saving rather than enforced like a class or teacher clash.
 */
export interface RoomConflictDto {
  lessonId: string;
  className: string;
  subjectName: string;
}

// ── Grades ──────────────────────────────────────────────────────────────────

export interface GradeDto extends LessonTypeRef {
  id: string;
  studentId: string;
  subjectId: string;
  classId: string;
  gradingPeriodId: string;
  /** The dated lesson it was given in, when it came from one. */
  lessonSessionId: string | null;
  value: number;
  gradeDate: DateOnly;
  comment: string | null;
  teacherId: string | null;
  enteredByName: string | null;
  createdAt: Timestamp;
}

export interface CreateGradeDto {
  studentId: string;
  subjectId: string;
  classId: string;
  gradingPeriodId: string;
  value: number;
  lessonTypeId?: string | null;
  gradeDate: DateOnly;
  comment?: string | null;
}

export interface UpdateGradeDto {
  value?: number;
  lessonTypeId?: string | null;
  gradeDate?: DateOnly;
  comment?: string | null;
}

/** A confirmed period grade (`gradingPeriodId` set) or year grade (null). */
export interface FinalGradeDto {
  id: string;
  studentId: string;
  subjectId: string;
  academicYearId: string;
  gradingPeriodId: string | null;
  value: number;
  confirmedAt: Timestamp;
}

export interface SetFinalGradeDto {
  studentId: string;
  subjectId: string;
  classId: string;
  /** null = the year's final grade. */
  gradingPeriodId: string | null;
  value: number;
}

export interface JournalRowDto {
  studentId: string;
  fullName: string;
  studentNumber: number;
  grades: GradeDto[];
  /** Rounded average of the period's grades; a suggestion, never stored. */
  suggestedFinal: number | null;
  final: FinalGradeDto | null;
}

/** One class × subject × period, as a teacher enters it. */
export interface JournalDto {
  classId: string;
  className: string;
  subjectId: string;
  subjectName: string;
  period: GradingPeriodDto;
  canEdit: boolean;
  rows: JournalRowDto[];
}

/** Year view of the same class × subject: period finals and the year final. */
export interface YearJournalRowDto {
  studentId: string;
  fullName: string;
  studentNumber: number;
  periodFinals: Record<string, number | null>;
  suggestedFinal: number | null;
  final: FinalGradeDto | null;
}

export interface YearJournalDto {
  classId: string;
  className: string;
  subjectId: string;
  subjectName: string;
  periods: GradingPeriodDto[];
  canEdit: boolean;
  rows: YearJournalRowDto[];
}

// ── Student academic record ─────────────────────────────────────────────────

export interface StudentSubjectResultDto {
  subjectId: string;
  subjectName: string;
  /** periodId → confirmed period grade. */
  periodFinals: Record<string, number | null>;
  yearFinal: number | null;
}

export interface StudentYearRecordDto {
  academicYearId: string;
  academicYearName: string;
  gradeLevel: number | null;
  className: string | null;
  periods: GradingPeriodDto[];
  subjects: StudentSubjectResultDto[];
  overall: OverallResult;
}

export interface StudentAcademicDto {
  studentId: string;
  studentNumber: number;
  currentClass: ClassHistoryDto | null;
  history: ClassHistoryDto[];
  exits: StudentExitDto[];
  years: StudentYearRecordDto[];
}

// ── Tabel / transcript ──────────────────────────────────────────────────────

/** Exactly what was printed, frozen at generation time. */
export interface TranscriptSnapshot {
  schoolName: string;
  student: {
    fullName: string;
    studentNumber: number;
    dateOfBirth: DateOnly | null;
  };
  academicYearName: string;
  gradeLevel: number | null;
  className: string | null;
  classTeacherName: string | null;
  /** Null = the whole year. */
  periodName: string | null;
  periods: { id: string; name: string }[];
  rows: { subjectName: string; periods: (number | null)[]; final: number | null }[];
  overall: OverallResult;
}

export interface TranscriptDto {
  id: string;
  studentId: string;
  academicYearId: string;
  gradingPeriodId: string | null;
  /** `TR-2026-000123`, unique within the school. */
  documentNumber: string;
  snapshot: TranscriptSnapshot;
  generatedByName: string | null;
  createdAt: Timestamp;
}

export interface CreateTranscriptDto {
  studentId: string;
  academicYearId: string;
  /** Omit or null for the full year. */
  gradingPeriodId?: string | null;
}

// ── Teacher accounts & the teacher's own view ───────────────────────────────

export interface TeacherAccountResultDto {
  teacherId: string;
  phone: string;
  /** Shown once; never stored in plaintext. */
  tempPassword: string;
}

export interface TeacherAssignmentDto {
  assignmentId: string;
  classId: string;
  className: string;
  academicYearId: string;
  subjectId: string;
  subjectName: string;
  studentCount: number;
}

export interface TeacherHomeDto {
  teacherId: string;
  fullName: string;
  assignments: TeacherAssignmentDto[];
  lessons: LessonDto[];
  /** Today's lessons, each with its own attendance and grading progress. */
  today: LessonSessionDto[];
}

// ── Lesson sessions ──────────────────────────────────────────────────

/**
 * One lesson on one date — the thing attendance and grades both belong to.
 *
 * A timetable entry repeats every week, so the journal shows a row for every
 * date it falls on; `id` is null until somebody opens it, and the row is
 * written the moment attendance, grades or lesson notes are saved. Because
 * `attendanceDone` and `gradesDone` are separate flags, a teacher can finish
 * the register in the first minute of the lesson and enter marks days later.
 */
export interface LessonSessionDto extends LessonTypeRef {
  /** Null while the lesson exists only in the timetable. */
  id: string | null;
  /** The timetable entry it came from; null once that entry is removed. */
  lessonId: string | null;
  date: DateOnly;
  academicYearId: string;
  gradingPeriodId: string | null;
  gradingPeriodName: string | null;
  classId: string;
  className: string;
  subjectId: string;
  subjectName: string;
  teacherId: string | null;
  teacherName: string | null;
  timeSlotId: string | null;
  lessonNumber: number | null;
  startTime: string | null;
  endTime: string | null;
  dayOfWeek: Weekday;
  room: string | null;
  topic: string | null;
  homework: string | null;
  status: LessonSessionStatus;
  attendanceDone: boolean;
  gradesDone: boolean;
  studentCount: number;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  excusedCount: number;
  gradeCount: number;
  /** False in a closed year or a locked period, and for another teacher's lesson. */
  canEdit: boolean;
}

export interface SessionAttendanceDto {
  status: AttendanceStatus;
  reason: string | null;
  recordedByName: string | null;
  updatedAt: Timestamp;
}

/** One student as the open lesson shows them: their register line and marks. */
export interface SessionStudentDto {
  studentId: string;
  fullName: string;
  studentNumber: number;
  attendance: SessionAttendanceDto | null;
  grades: GradeDto[];
}

export interface LessonSessionDetailDto extends LessonSessionDto {
  id: string;
  notes: string | null;
  students: SessionStudentDto[];
}

/** Which dates the journal covers, and what to show from them. */
export interface LessonJournalQuery {
  from: DateOnly;
  to: DateOnly;
  classId?: string;
  subjectId?: string;
  teacherId?: string;
  /** `pending` = attendance still not taken on a lesson already held. */
  state?: 'all' | 'pending' | 'done';
}

export interface OpenLessonSessionDto {
  lessonId: string;
  date: DateOnly;
}

export interface UpdateLessonSessionDto {
  topic?: string | null;
  homework?: string | null;
  notes?: string | null;
  room?: string | null;
  lessonTypeId?: string | null;
  status?: LessonSessionStatus;
}

export interface AttendanceEntryDto {
  studentId: string;
  status: AttendanceStatus;
  reason?: string | null;
}

export interface SaveAttendanceDto {
  entries: AttendanceEntryDto[];
  /** Mark the register finished. Grades are untouched either way. */
  complete?: boolean;
}

export interface SessionGradeEntryDto {
  studentId: string;
  /** Null removes this student's mark for the lesson (it is voided, not erased). */
  value: number | null;
  comment?: string | null;
}

export interface SaveSessionGradesDto {
  entries: SessionGradeEntryDto[];
  complete?: boolean;
}

/**
 * What a save actually changed, alongside the lesson as it now stands.
 *
 * The changes travel back rather than being worked out from the response,
 * because this is what the activity log records: an attendance correction is
 * only meaningful as "present → absent", and the row that says so has to be
 * written from the same transaction that made the change.
 */
export interface AttendanceChangeDto {
  studentId: string;
  fullName: string;
  from: AttendanceStatus | null;
  to: AttendanceStatus;
}

export interface SaveAttendanceResultDto {
  session: LessonSessionDetailDto;
  changes: AttendanceChangeDto[];
  completed: boolean | null;
}

export interface GradeChangeDto {
  studentId: string;
  fullName: string;
  from: number | null;
  to: number | null;
}

export interface SaveGradesResultDto {
  session: LessonSessionDetailDto;
  changes: GradeChangeDto[];
  completed: boolean | null;
}

// ── Attendance records & reports ───────────────────────────────────────

export interface AttendanceSummaryDto {
  studentId: string;
  fullName: string;
  studentNumber: number;
  /** Lessons whose register was taken while the student was in the class. */
  total: number;
  present: number;
  absent: number;
  late: number;
  excused: number;
  /** Present or late, over the total, rounded to one decimal. */
  attendancePercent: number;
}

export interface StudentAttendanceRowDto {
  sessionId: string;
  date: DateOnly;
  lessonNumber: number | null;
  subjectId: string;
  subjectName: string;
  status: AttendanceStatus;
  reason: string | null;
}

export interface StudentAttendanceDto {
  studentId: string;
  from: DateOnly;
  to: DateOnly;
  summary: AttendanceSummaryDto;
  rows: StudentAttendanceRowDto[];
}

export interface AttendanceReportDto {
  classId: string;
  className: string;
  from: DateOnly;
  to: DateOnly;
  sessions: number;
  rows: AttendanceSummaryDto[];
}

export interface GradeReportRowDto {
  subjectId: string;
  subjectName: string;
  teacherName: string | null;
  /** Mark value (`"1"`…`"5"`) → how many were given. */
  counts: Record<string, number>;
  marks: number;
  average: number | null;
  /** Confirmed period grades of 3 or more, over those confirmed. */
  passRate: number | null;
}

export interface GradeReportDto {
  classId: string;
  className: string;
  gradingPeriodId: string;
  periodName: string;
  rows: GradeReportRowDto[];
}

// ── Administrator monitoring ─────────────────────────────────────────

export interface MonitoringRowDto {
  id: string;
  name: string;
  lessons: number;
  attendanceDone: number;
  gradesDone: number;
  absent: number;
  late: number;
}

export interface SchoolMonitoringDto {
  date: DateOnly;
  lessons: number;
  attendanceDone: number;
  gradesDone: number;
  expectedStudents: number;
  present: number;
  absent: number;
  late: number;
  excused: number;
  classes: MonitoringRowDto[];
  teachers: MonitoringRowDto[];
  /** Lessons whose time has passed with no register taken. */
  missing: LessonSessionDto[];
}

// ── A dated week of lessons ─────────────────────────────────────────────────

/** One mark on a student's week. */
export interface WeekMarkDto extends LessonTypeRef {
  id: string;
  value: number;
  date: DateOnly;
  comment: string | null;
  teacherName: string | null;
  subjectName: string;
}

export interface WeekLessonDto extends LessonTypeRef {
  /** Null until somebody opens the lesson; the timetable already says it exists. */
  sessionId: string | null;
  lessonId: string | null;
  date: DateOnly;
  classId: string;
  className: string;
  subjectId: string;
  subjectName: string;
  teacherName: string | null;
  timeSlotId: string | null;
  lessonNumber: number | null;
  startTime: string | null;
  endTime: string | null;
  room: string | null;
  topic: string | null;
  status: LessonSessionDto['status'];
  /** Whether this person may go into the lesson from a group's page. */
  canOpen: boolean;
  /** This student's marks from it, on a student's week. */
  marks: WeekMarkDto[];
}

export interface SchoolWeekDto {
  today: DateOnly;
  /** The Monday and Sunday of the week. */
  from: DateOnly;
  to: DateOnly;
  /** How far the arrows go. Null when there is nothing to show at all. */
  minDate: DateOnly | null;
  maxDate: DateOnly | null;
  /** The chorak the week falls in; null during a holiday. */
  periodName: string | null;
  days: { date: DateOnly; weekday: Weekday }[];
  slots: TimeSlotDto[];
  lessons: WeekLessonDto[];
}

export interface GroupWeekDto extends SchoolWeekDto {
  /** The classes connected to this group. */
  classes: { id: string; name: string }[];
  /** Which of them this week shows. */
  classId: string | null;
}

/**
 * Where one class is in its day. A cancelled lesson does not count.
 * `lesson`: one is running now. `break`: some of today's are over and some are
 * still to come. `beforeLessons`: today's have not started. `finished`: today's
 * are over. `dayOff`: none today (a weekend or a holiday).
 */
export type ClassNowState = 'lesson' | 'break' | 'beforeLessons' | 'finished' | 'dayOff';

export interface ClassNowDto {
  classId: string;
  className: string;
  state: ClassNowState;
  current: WeekLessonDto | null;
  /** The next lesson after now, today or on a later day; null when none is near. */
  next: WeekLessonDto | null;
}

/**
 * What a school group's classes are doing at this minute, by the organization's
 * clock rather than the viewer's. It is about today whatever week the table
 * beside it shows, and the page asks again every minute.
 */
export interface GroupNowDto {
  today: DateOnly;
  /** `HH:MM`. */
  time: string;
  classes: ClassNowDto[];
}

export interface StudentWeekDto extends SchoolWeekDto {
  /** Marks from a day with no lesson of that subject, so they have no square. */
  otherMarks: WeekMarkDto[];
}
