import { IsIn, IsNumber, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';
import { PAYMENT_TYPES, type PaymentType } from '@edu/contracts';
import { IsMonthKey } from '../../../common/validators/is-month-key.validator';

export class RecordPaymentDto {
  @IsUUID()
  studentId: string;

  @IsUUID()
  courseId: string;

  /** `YYYY-MM`. The server pins it to the first of the month. */
  @IsMonthKey()
  billingMonth: string;

  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  amount: number;

  @IsOptional() @IsString() @MaxLength(30)
  paymentMethod?: string;

  @IsOptional() @IsIn(PAYMENT_TYPES)
  paymentType?: PaymentType;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string;
}

export class MarkPaidDto {
  @IsOptional() @IsString() @MaxLength(30)
  paymentMethod?: string;
}

export class GenerateMonthDto {
  @IsMonthKey()
  billingMonth: string;
}
