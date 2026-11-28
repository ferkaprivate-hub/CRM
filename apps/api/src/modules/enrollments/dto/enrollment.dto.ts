import { IsBoolean, IsIn, IsNumber, IsOptional, IsUUID, Min } from 'class-validator';
import { ENROLLMENT_STATUSES, type EnrollmentStatus } from '@edu/contracts';
import { IsIsoDate } from '../../../common/validators/is-iso-date.validator';

export class CreateEnrollmentDto {
  @IsUUID()
  studentId: string;

  @IsUUID()
  courseId: string;

  @IsIsoDate()
  enrollmentDate: string;

  @IsOptional() @IsIn(ENROLLMENT_STATUSES)
  status?: EnrollmentStatus;

  /**
   * Null means "use the group's fee". Zero is a real value — a full
   * scholarship — and is deliberately distinguishable from null here, which the
   * pre-rewrite `Number(fee) || course.monthly_fee` could not do.
   */
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  individualMonthlyFee?: number | null;

  /** A course centre: a discount given every month as the student joins. Needs `students.update`. */
  @IsOptional() @IsUUID()
  discountId?: string | null;

  /** Whether that discount covers the month they join. Defaults to true. */
  @IsOptional() @IsBoolean()
  discountThisMonth?: boolean;
}

export class UpdateEnrollmentDto {
  @IsOptional() @IsIsoDate()
  enrollmentDate?: string;

  @IsOptional() @IsIn(ENROLLMENT_STATUSES)
  status?: EnrollmentStatus;

  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  individualMonthlyFee?: number | null;
}
