import {
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { IsIsoDate } from '../../../common/validators/is-iso-date.validator';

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
