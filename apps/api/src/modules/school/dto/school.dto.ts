import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import {
  ACADEMIC_YEAR_STATUSES,
  ATTENDANCE_STATUSES,
  GRADE_MAX,
  GRADE_MIN,
  LESSON_SESSION_STATUSES,
  PERIOD_TYPES,
  WEEKDAYS,
  type AcademicYearStatus,
  type AttendanceStatus,
  type LessonSessionStatus,
  type PeriodType,
  type Weekday,
} from '@edu/contracts';
import { IsIsoDate } from '../../../common/validators/is-iso-date.validator';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

// ── Academic years ──────────────────────────────────────────────────────────

export class CreateAcademicYearDto {
  @IsString() @MinLength(2) @MaxLength(50)
  name: string;

  @IsIsoDate()
  startDate: string;

  @IsIsoDate()
  endDate: string;

  @IsIn(PERIOD_TYPES)
  periodType: PeriodType;

  @IsOptional() @IsIn(ACADEMIC_YEAR_STATUSES)
  status?: AcademicYearStatus;
}

export class UpdateAcademicYearDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(50)
  name?: string;

  @IsOptional() @IsIsoDate()
  startDate?: string;

  @IsOptional() @IsIsoDate()
  endDate?: string;

  @IsOptional() @IsIn(ACADEMIC_YEAR_STATUSES)
  status?: AcademicYearStatus;
}

export class UpdateGradingPeriodDto {
  @IsOptional() @IsIsoDate()
  startDate?: string;

  @IsOptional() @IsIsoDate()
  endDate?: string;

  @IsOptional() @IsBoolean()
  locked?: boolean;
}

// ── Configuration ───────────────────────────────────────────────────────────

export class CreateTimeSlotDto {
  @IsInt() @Min(1) @Max(20)
  lessonNumber: number;

  @Matches(TIME)
  startTime: string;

  @Matches(TIME)
  endTime: string;
}

export class UpdateTimeSlotDto {
  @IsOptional() @IsInt() @Min(1) @Max(20)
  lessonNumber?: number;

  @IsOptional() @Matches(TIME)
  startTime?: string;

  @IsOptional() @Matches(TIME)
  endTime?: string;
}

export class UpdateSchoolSettingsDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(7) @IsIn(WEEKDAYS, { each: true })
  workingDays: Weekday[];
}

export class CreateSubjectDto {
  @IsString() @MinLength(1) @MaxLength(100)
  name: string;
}

export class UpdateSubjectDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(100)
  name?: string;

  @IsOptional() @IsBoolean()
  archived?: boolean;
}

export class CreateLessonTypeDto {
  @IsString() @MinLength(1) @MaxLength(100)
  name: string;
}

export class UpdateLessonTypeDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(100)
  name?: string;

  @IsOptional() @IsInt() @Min(0) @Max(999)
  sequence?: number;

  @IsOptional() @IsBoolean()
  archived?: boolean;
}

// ── Classes ─────────────────────────────────────────────────────────────────

export class ClassListQueryDto {
  @IsOptional() @IsUUID()
  academicYearId?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(12)
  gradeLevel?: number;

  @IsOptional() @IsString() @MaxLength(100)
  search?: string;
}

export class CreateSchoolClassDto {
  @IsUUID()
  academicYearId: string;

  @IsInt() @Min(1) @Max(12)
  gradeLevel: number;

  @IsString() @MinLength(1) @MaxLength(10) @Matches(/^[\p{L}\d]+$/u)
  section: string;

  @IsOptional() @IsUUID()
  classTeacherId?: string | null;
}

export class UpdateSchoolClassDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(10) @Matches(/^[\p{L}\d]+$/u)
  section?: string;

  @IsOptional() @IsUUID()
  classTeacherId?: string | null;
}

export class SetClassGroupDto {
  @IsOptional() @IsUUID()
  courseId?: string | null;
}

export class AddClassStudentsDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @IsUUID('all', { each: true })
  studentIds: string[];

  @IsIsoDate()
  startDate: string;
}

export class TransferStudentDto {
  @IsUUID()
  toClassId: string;

  @IsIsoDate()
  date: string;
}

export class RemoveFromSchoolDto {
  @IsIsoDate()
  date: string;

  @IsOptional() @IsString() @MaxLength(1000)
  reason?: string | null;

  @IsOptional() @IsString() @MaxLength(200)
  destinationSchool?: string | null;
}

export class UpdateAssignmentDto {
  @IsOptional() @IsUUID()
  teacherId: string | null;
}

// ── Curriculum ──────────────────────────────────────────────────────────────

export class CurriculumQueryDto {
  @IsUUID()
  academicYearId: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(12)
  gradeLevel?: number;

  @IsOptional() @IsIn(['true', 'false'])
  includeArchived?: 'true' | 'false';
}

export class CreateCurriculumDto {
  @IsUUID()
  academicYearId: string;

  @IsInt() @Min(1) @Max(12)
  gradeLevel: number;

  @IsOptional() @IsUUID()
  subjectId?: string;

  @IsOptional() @IsString() @MinLength(1) @MaxLength(100)
  subjectName?: string;

  @IsInt() @Min(1) @Max(40)
  weeklyHours: number;

  @IsArray() @ArrayMaxSize(50) @IsUUID('all', { each: true })
  classIds: string[];

  @IsOptional() @IsUUID()
  teacherId?: string | null;

  @IsOptional() @IsUUID()
  lessonTypeId?: string | null;
}

export class UpdateCurriculumDto {
  @IsOptional() @IsInt() @Min(1) @Max(40)
  weeklyHours?: number;

  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsUUID('all', { each: true })
  classIds?: string[];

  @IsOptional() @IsUUID()
  teacherId?: string | null;

  @IsOptional() @IsUUID()
  lessonTypeId?: string | null;

  @IsOptional() @IsBoolean()
  archived?: boolean;
}

export class CopyCurriculumDto {
  @IsUUID()
  fromAcademicYearId: string;

  @IsUUID()
  toAcademicYearId: string;

  @IsBoolean()
  includeAssignments: boolean;
}

// ── Timetable ───────────────────────────────────────────────────────────────

export class LessonQueryDto {
  @IsOptional() @IsUUID()
  classId?: string;

  @IsOptional() @IsUUID()
  teacherId?: string;

  @IsOptional() @IsUUID()
  academicYearId?: string;
}

export class CreateLessonDto {
  @IsUUID()
  classId: string;

  @IsUUID()
  subjectId: string;

  @IsUUID()
  timeSlotId: string;

  @IsIn(WEEKDAYS)
  dayOfWeek: Weekday;

  @IsOptional() @IsString() @MaxLength(50)
  room?: string | null;

  @IsOptional() @IsUUID()
  teacherId?: string | null;

  @IsOptional() @IsUUID()
  lessonTypeId?: string | null;
}

export class RoomConflictQueryDto {
  @IsUUID()
  academicYearId: string;

  @IsUUID()
  timeSlotId: string;

  @IsIn(WEEKDAYS) @Type(() => Number)
  dayOfWeek: Weekday;

  @IsString() @MaxLength(50)
  room: string;

  /** The lesson being edited, so it does not clash with itself. */
  @IsOptional() @IsUUID()
  exceptId?: string;
}

export class UpdateLessonDto {
  @IsOptional() @IsUUID()
  subjectId?: string;

  @IsOptional() @IsUUID()
  timeSlotId?: string;

  @IsOptional() @IsIn(WEEKDAYS)
  dayOfWeek?: Weekday;

  @IsOptional() @IsString() @MaxLength(50)
  room?: string | null;

  @IsOptional() @IsUUID()
  teacherId?: string | null;

  @IsOptional() @IsUUID()
  lessonTypeId?: string | null;
}

// ── Grades ──────────────────────────────────────────────────────────────────

export class JournalQueryDto {
  @IsUUID()
  classId: string;

  @IsUUID()
  subjectId: string;

  @IsUUID()
  gradingPeriodId: string;
}

export class YearJournalQueryDto {
  @IsUUID()
  classId: string;

  @IsUUID()
  subjectId: string;
}

export class CreateGradeDto {
  @IsUUID()
  studentId: string;

  @IsUUID()
  subjectId: string;

  @IsUUID()
  classId: string;

  @IsUUID()
  gradingPeriodId: string;

  @IsInt() @Min(GRADE_MIN) @Max(GRADE_MAX)
  value: number;

  @IsOptional() @IsUUID()
  lessonTypeId?: string | null;

  @IsIsoDate()
  gradeDate: string;

  @IsOptional() @IsString() @MaxLength(500)
  comment?: string | null;
}

export class UpdateGradeDto {
  @IsOptional() @IsInt() @Min(GRADE_MIN) @Max(GRADE_MAX)
  value?: number;

  @IsOptional() @IsUUID()
  lessonTypeId?: string | null;

  @IsOptional() @IsIsoDate()
  gradeDate?: string;

  @IsOptional() @IsString() @MaxLength(500)
  comment?: string | null;
}

export class SetFinalGradeDto {
  @IsUUID()
  studentId: string;

  @IsUUID()
  subjectId: string;

  @IsUUID()
  classId: string;

  @IsOptional() @IsUUID()
  gradingPeriodId: string | null;

  @IsInt() @Min(GRADE_MIN) @Max(GRADE_MAX)
  value: number;
}

// ── Tabel ───────────────────────────────────────────────────────────────────

export class CreateTranscriptDto {
  @IsUUID()
  studentId: string;

  @IsUUID()
  academicYearId: string;

  @IsOptional() @IsUUID()
  gradingPeriodId?: string | null;
}

export class TranscriptQueryDto {
  @IsUUID()
  studentId: string;
}

// ── Lesson sessions ─────────────────────────────────────────────────────

export class SessionQueryDto {
  @IsIsoDate()
  from: string;

  @IsIsoDate()
  to: string;

  @IsOptional() @IsUUID()
  classId?: string;

  @IsOptional() @IsUUID()
  subjectId?: string;

  @IsOptional() @IsUUID()
  teacherId?: string;

  @IsOptional() @IsIn(['all', 'pending', 'done'])
  state?: 'all' | 'pending' | 'done';
}

export class StudentWeekQueryDto {
  /** Any day in the week wanted; today when absent. */
  @IsOptional() @IsIsoDate()
  date?: string;
}

export class GroupWeekQueryDto extends StudentWeekQueryDto {
  @IsOptional() @IsUUID()
  classId?: string;
}

export class DayQueryDto {
  @IsIsoDate()
  date: string;

  @IsOptional() @IsUUID()
  classId?: string;

  @IsOptional() @IsUUID()
  teacherId?: string;
}

export class OpenLessonSessionDto {
  @IsUUID()
  lessonId: string;

  @IsIsoDate()
  date: string;
}

export class UpdateLessonSessionDto {
  @IsOptional() @IsString() @MaxLength(300)
  topic?: string | null;

  @IsOptional() @IsString() @MaxLength(2000)
  homework?: string | null;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string | null;

  @IsOptional() @IsString() @MaxLength(50)
  room?: string | null;

  @IsOptional() @IsUUID()
  lessonTypeId?: string | null;

  @IsOptional() @IsIn(LESSON_SESSION_STATUSES)
  status?: LessonSessionStatus;
}

export class AttendanceEntryDto {
  @IsUUID()
  studentId: string;

  @IsIn(ATTENDANCE_STATUSES)
  status: AttendanceStatus;

  @IsOptional() @IsString() @MaxLength(300)
  reason?: string | null;
}

export class SaveAttendanceDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => AttendanceEntryDto)
  entries: AttendanceEntryDto[];

  @IsOptional() @IsBoolean()
  complete?: boolean;
}

export class SessionGradeEntryDto {
  @IsUUID()
  studentId: string;

  // Null is meaningful — it removes the student's mark for this lesson — so
  // `@IsOptional()` (which also skips null) would let it through unchecked.
  @ValidateIf((o: SessionGradeEntryDto) => o.value !== null)
  @IsInt() @Min(GRADE_MIN) @Max(GRADE_MAX)
  value: number | null;

  @IsOptional() @IsString() @MaxLength(500)
  comment?: string | null;
}

export class SaveSessionGradesDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => SessionGradeEntryDto)
  entries: SessionGradeEntryDto[];

  @IsOptional() @IsBoolean()
  complete?: boolean;
}

// ── Reports ────────────────────────────────────────────────────────────

export class AttendanceReportQueryDto {
  @IsUUID()
  classId: string;

  @IsIsoDate()
  from: string;

  @IsIsoDate()
  to: string;
}

export class StudentAttendanceQueryDto {
  @IsIsoDate()
  from: string;

  @IsIsoDate()
  to: string;
}

export class GradeReportQueryDto {
  @IsUUID()
  classId: string;

  @IsUUID()
  gradingPeriodId: string;
}
