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
} from 'class-validator';
import { Type } from 'class-transformer';
import {
  ACADEMIC_YEAR_STATUSES,
  GRADE_MAX,
  GRADE_MIN,
  GRADE_TYPES,
  PERIOD_TYPES,
  WEEKDAYS,
  type AcademicYearStatus,
  type GradeType,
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
}

export class UpdateCurriculumDto {
  @IsOptional() @IsInt() @Min(1) @Max(40)
  weeklyHours?: number;

  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsUUID('all', { each: true })
  classIds?: string[];

  @IsOptional() @IsUUID()
  teacherId?: string | null;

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

  @IsIn(GRADE_TYPES)
  gradeType: GradeType;

  @IsIsoDate()
  gradeDate: string;

  @IsOptional() @IsString() @MaxLength(500)
  comment?: string | null;
}

export class UpdateGradeDto {
  @IsOptional() @IsInt() @Min(GRADE_MIN) @Max(GRADE_MAX)
  value?: number;

  @IsOptional() @IsIn(GRADE_TYPES)
  gradeType?: GradeType;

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
