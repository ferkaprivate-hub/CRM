import type { DateOnly, Timestamp } from './common';
import type {
  AcademicYearStatus,
  ClassEndReason,
  GradeType,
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
  studentCount: number;
  createdAt: Timestamp;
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

export interface CurriculumItemDto {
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
}

export interface UpdateCurriculumDto {
  weeklyHours?: number;
  classIds?: string[];
  /** Applied to every selected class; a class can be changed alone afterwards. */
  teacherId?: string | null;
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
export interface ClassSubjectDto {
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

export interface LessonDto {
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
}

export type UpdateLessonDto = Partial<Omit<CreateLessonDto, 'classId'>>;

// ── Grades ──────────────────────────────────────────────────────────────────

export interface GradeDto {
  id: string;
  studentId: string;
  subjectId: string;
  classId: string;
  gradingPeriodId: string;
  value: number;
  gradeType: GradeType;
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
  gradeType: GradeType;
  gradeDate: DateOnly;
  comment?: string | null;
}

export interface UpdateGradeDto {
  value?: number;
  gradeType?: GradeType;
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
}
