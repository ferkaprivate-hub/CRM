import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsNumber, IsString, IsUUID, Max, MaxLength, Min, MinLength, ValidateIf, ValidateNested } from 'class-validator';
import { GRADE_TYPES, type GradeType } from '@edu/contracts';
import { MAX_CATEGORY_POINTS } from '@edu/core';
import { validationMessage } from '../../../common/i18n';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

const NAME = { message: validationMessage('gradingCategory.name') };
const POINTS = { message: validationMessage('gradingCategory.maxPoints') };

export class CreateGradingCategoryDto {
  @Transform(trim) @IsString(NAME) @MinLength(1, NAME) @MaxLength(100, NAME)
  name: string;

  @IsInt(POINTS) @Min(1, POINTS) @Max(MAX_CATEGORY_POINTS, POINTS)
  maxPoints: number;
}

export class UpdateGradingCategoryDto {
  // Not `@IsOptional()`: that lets `null` through, and neither field can be emptied.
  @ValidateIf((_o, value) => value !== undefined)
  @Transform(trim) @IsString(NAME) @MinLength(1, NAME) @MaxLength(100, NAME)
  name?: string;

  @ValidateIf((_o, value) => value !== undefined)
  @IsInt(POINTS) @Min(1, POINTS) @Max(MAX_CATEGORY_POINTS, POINTS)
  maxPoints?: number;
}

/** Inside a save of attendance. Limits are the service's, which can name the student and the category. */
export class LessonGradeInputDto {
  @IsUUID()
  studentId: string;

  @IsNumber()
  value: number;
}

export class LessonGradingInputDto {
  @IsUUID()
  categoryId: string;

  @IsIn(GRADE_TYPES)
  type: GradeType;

  @IsArray()
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => LessonGradeInputDto)
  grades: LessonGradeInputDto[];
}
