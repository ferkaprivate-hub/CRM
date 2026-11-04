import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { IsIsoDate } from '../../../common/validators/is-iso-date.validator';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** One weekly slot of a group. Saved as part of the group, never on its own. */
export class CourseSessionInputDto {
  @IsInt() @Min(1) @Max(7)
  dayOfWeek: number;

  @Matches(TIME)
  startTime: string;

  @Matches(TIME)
  endTime: string;

  @IsOptional() @IsUUID()
  roomId?: string | null;
}

export class CreateCourseDto {
  @IsString() @MinLength(1) @MaxLength(200)
  name: string;

  @IsOptional() @IsString() @MaxLength(2000)
  description?: string | null;

  @IsOptional() @IsString() @MaxLength(100)
  level?: string | null;

  @IsOptional() @IsString() @MaxLength(100)
  subject?: string | null;

  @IsOptional() @IsUUID()
  teacherId?: string | null;

  @IsOptional() @IsString() @MaxLength(500)
  schedule?: string | null;

  /**
   * The whole weekly schedule, replaced as one list. Twenty-one is three
   * lessons a day every day; past that it is a data-entry accident.
   */
  @IsOptional() @IsArray() @ArrayMaxSize(21) @ValidateNested({ each: true }) @Type(() => CourseSessionInputDto)
  sessions?: CourseSessionInputDto[];

  @IsOptional() @IsInt() @Min(1) @Max(10000)
  capacity?: number | null;

  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  monthlyFee: number;

  @IsOptional() @IsIsoDate()
  startDate?: string | null;

  @IsOptional() @IsIsoDate()
  endDate?: string | null;

  @IsOptional() @IsBoolean()
  isActive?: boolean;

  @IsOptional() @IsUUID()
  officeId?: string | null;
}

export class UpdateCourseDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(200)
  name?: string;

  @IsOptional() @IsString() @MaxLength(2000)
  description?: string | null;

  @IsOptional() @IsString() @MaxLength(100)
  level?: string | null;

  @IsOptional() @IsString() @MaxLength(100)
  subject?: string | null;

  @IsOptional() @IsUUID()
  teacherId?: string | null;

  @IsOptional() @IsString() @MaxLength(500)
  schedule?: string | null;

  @IsOptional() @IsArray() @ArrayMaxSize(21) @ValidateNested({ each: true }) @Type(() => CourseSessionInputDto)
  sessions?: CourseSessionInputDto[];

  @IsOptional() @IsInt() @Min(1) @Max(10000)
  capacity?: number | null;

  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  monthlyFee?: number;

  @IsOptional() @IsIsoDate()
  startDate?: string | null;

  @IsOptional() @IsIsoDate()
  endDate?: string | null;

  @IsOptional() @IsBoolean()
  isActive?: boolean;

  @IsOptional() @IsUUID()
  officeId?: string | null;
}
