import { IsIn, IsNumber, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';
import { PAYMENT_TYPES, type PaymentType } from '@edu/contracts';
import { IsIsoDate } from '../../../common/validators/is-iso-date.validator';
import { IsMonthKey } from '../../../common/validators/is-month-key.validator';

/** The status is never sent: it follows the amounts (`PaymentsService.settle`). */
export class CreatePaymentDto {
  @IsUUID() studentId: string;
  @IsUUID() courseId: string;

  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  amount: number;

  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  amountPaid?: number;

  @IsMonthKey()
  billingMonth: string;

  @IsOptional() @IsIsoDate()
  dueDate?: string | null;

  @IsOptional() @IsIn(PAYMENT_TYPES)
  paymentType?: PaymentType;

  @IsOptional() @IsString() @MaxLength(30)
  paymentMethod?: string | null;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string | null;
}

export class UpdatePaymentDto {
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  amount?: number;

  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  amountPaid?: number;

  @IsOptional() @IsIsoDate()
  dueDate?: string | null;

  @IsOptional() @IsString() @MaxLength(30)
  paymentMethod?: string | null;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string | null;
}
