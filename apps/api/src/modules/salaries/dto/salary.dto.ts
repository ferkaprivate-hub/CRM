import { IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { SALARY_ADJUSTMENT_KINDS, SALARY_TYPES, type SalaryAdjustmentKind, type SalaryType } from '@edu/contracts';
import { validationMessage } from '../../../common/i18n';
import { IsIsoDate } from '../../../common/validators/is-iso-date.validator';
import { IsMonthKey } from '../../../common/validators/is-month-key.validator';

export class SalaryMonthQueryDto {
  /** `YYYY-MM`; the organization's current month when omitted. */
  @IsOptional() @IsMonthKey()
  month?: string;
}

export class CreateSalaryTariffDto {
  @IsIn(SALARY_TYPES)
  type: SalaryType;

  @IsString() @MinLength(1) @MaxLength(100)
  name: string;

  /** Refused at 0 by the service, with its own message. */
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  amount: number;
}

/** No `type`: the whitelist refuses it, because a tariff's type never changes. */
export class UpdateSalaryTariffDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(100)
  name?: string;

  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  amount?: number;
}

export class SetTeacherSalaryDto {
  /** Null takes the teacher off any tariff from this month. */
  @ValidateIf((_o, value) => value !== null) @IsUUID()
  tariffId: string | null;
}

export class RecordSalaryPayoutDto {
  @IsMonthKey()
  month: string;

  /** Omit to pay everything still owed. */
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  amount?: number;

  @IsOptional() @IsIsoDate()
  paidOn?: string;

  @IsOptional() @IsString() @MaxLength(30)
  paymentMethod?: string | null;

  @IsOptional() @IsString() @MaxLength(500)
  notes?: string | null;
}

export class CancelSalaryPayoutDto {
  @IsOptional() @IsString() @MaxLength(300)
  reason?: string | null;
}

export class GiveSalaryAdjustmentDto {
  @IsIn(SALARY_ADJUSTMENT_KINDS)
  kind: SalaryAdjustmentKind;

  /** A penalty for a skipped lesson counts in the lesson's month; another month is refused. */
  @IsMonthKey()
  month: string;

  /** Whole so'm above 0. */
  @IsInt({ message: validationMessage('salaryAdjustment.amountWhole') })
  @Min(1, { message: validationMessage('salaryAdjustment.amountWhole') })
  amount: number;

  /** Only spaces are refused by the service, with the same message. */
  @IsString({ message: validationMessage('salaryAdjustment.reasonRequired') })
  @MinLength(1, { message: validationMessage('salaryAdjustment.reasonRequired') })
  @MaxLength(500)
  reason: string;

  @IsOptional() @IsUUID()
  skippedLessonId?: string | null;
}

export class CancelSalaryAdjustmentDto {
  @IsOptional() @IsString() @MaxLength(300)
  reason?: string | null;
}
