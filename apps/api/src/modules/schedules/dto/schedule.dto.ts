import { Transform, Type } from 'class-transformer';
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
  ValidateNested,
} from 'class-validator';
import { ATTENDANCE_STATUSES, type AttendanceStatus } from '@edu/contracts';
import { validationMessage } from '../../../common/i18n';
import { IsIsoDate } from '../../../common/validators/is-iso-date.validator';
import { LessonGradingInputDto } from '../../grading/dto/grading.dto';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

const blankToNull = ({ value }: { value: unknown }) => (typeof value === 'string' && value.trim() === '' ? null : value);

/** One weekly lesson of a schedule. Saved as a whole list, never on its own. */
export class ScheduleSlotDto {
  @IsInt() @Min(1) @Max(7)
  dayOfWeek: number;

  @Matches(TIME)
  startTime: string;

  @Matches(TIME)
  endTime: string;

  @IsOptional() @IsUUID()
  roomId?: string | null;
}

export class CreateScheduleDto {
  @IsOptional() @IsUUID()
  teacherId?: string | null;

  @IsString() @IsIsoDate()
  startDate: string;

  @IsOptional() @Transform(blankToNull) @IsIsoDate()
  endDate?: string | null;

  /** Twenty-one is three lessons a day every day; past that it is an accident. */
  @IsArray()
  @ArrayMinSize(1, { message: validationMessage('schedule.noSlots') })
  @ArrayMaxSize(21)
  @ValidateNested({ each: true })
  @Type(() => ScheduleSlotDto)
  slots: ScheduleSlotDto[];
}

export class ChangeScheduleDto {
  @IsString() @IsIsoDate()
  fromDate: string;

  @IsOptional() @IsUUID()
  teacherId?: string | null;

  @IsOptional() @Transform(blankToNull) @IsIsoDate()
  endDate?: string | null;

  @IsArray()
  @ArrayMinSize(1, { message: validationMessage('schedule.noSlots') })
  @ArrayMaxSize(21)
  @ValidateNested({ each: true })
  @Type(() => ScheduleSlotDto)
  slots: ScheduleSlotDto[];
}

export class MoveLessonDto {
  @IsString() @IsIsoDate()
  date: string;

  @Matches(TIME)
  startTime: string;

  @Matches(TIME)
  endTime: string;

  @IsOptional() @IsUUID()
  roomId?: string | null;

  @IsOptional() @IsUUID()
  teacherId?: string | null;

  @IsOptional() @IsString() @MaxLength(300)
  reason?: string | null;
}

export class AttendanceEntryDto {
  @IsUUID()
  studentId: string;

  @IsIn(ATTENDANCE_STATUSES)
  status: AttendanceStatus;

  @IsOptional() @IsString() @MaxLength(300)
  reason?: string | null;

  /** To'lanadi / to'lanmaydi on a missed lesson in a Kunlik group; staff only. */
  @IsOptional() @IsBoolean()
  charged?: boolean | null;
}

export class LessonChargeDto {
  @IsUUID()
  studentId: string;

  @IsBoolean()
  charged: boolean;
}

export class SaveLessonAttendanceDto {
  @IsArray()
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => AttendanceEntryDto)
  entries: AttendanceEntryDto[];

  /** Left out, the lesson's categories and grades stay; `[]` clears them (see `LessonAttendanceInput`). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => LessonGradingInputDto)
  grading?: LessonGradingInputDto[] | null;

  /** Left out, the lesson's type stays as it is. */
  @IsOptional()
  @IsUUID()
  lessonTypeId?: string | null;
}

export class CalendarQueryDto {
  @IsOptional() @Matches(MONTH)
  month?: string;
}
