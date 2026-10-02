import { IsBoolean, IsIn, IsNumber, IsOptional, IsString, IsUUID, MaxLength, Min, MinLength } from 'class-validator';
import { DISCOUNT_APPLY_TO, DISCOUNT_TYPES, type DiscountApplyTo, type DiscountType } from '@edu/contracts';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { IsIsoDate } from '../../../common/validators/is-iso-date.validator';

/**
 * The student and group detail panels list discounts for one student or one
 * group. Without these fields declared, the whitelisting pipe rejected the
 * filter with a 400 — and since each panel loads its data in one batch, that
 * single failure made the whole panel read "not found".
 */
export class StudentDiscountListQueryDto extends PaginationQueryDto {
  @IsOptional() @IsUUID()
  studentId?: string;

  @IsOptional() @IsUUID()
  courseId?: string;
}

export class CreateDiscountDto {
  @IsString() @MinLength(1) @MaxLength(200)
  name: string;

  @IsOptional() @IsString() @MaxLength(1000)
  description?: string | null;

  @IsIn(DISCOUNT_TYPES)
  type: DiscountType;

  /** A percent discount is range-checked in the database as well. */
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  value: number;

  @IsOptional() @IsBoolean()
  isActive?: boolean;
}

export class UpdateDiscountDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(200) name?: string;
  @IsOptional() @IsString() @MaxLength(1000) description?: string | null;
  @IsOptional() @IsIn(DISCOUNT_TYPES) type?: DiscountType;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) value?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class CreateStudentDiscountDto {
  @IsUUID() studentId: string;
  @IsUUID() courseId: string;
  @IsUUID() discountId: string;

  @IsIn(DISCOUNT_APPLY_TO)
  applyTo: DiscountApplyTo;

  /** Required for `specific_month` and forbidden otherwise; a CHECK enforces it. */
  @IsOptional() @IsIsoDate()
  targetMonth?: string | null;
}
