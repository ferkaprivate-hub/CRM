import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsUUID } from 'class-validator';
import { PAYMENT_STATUSES, PAYMENT_TYPES, type PaymentStatus, type PaymentType } from '@edu/contracts';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { IsMonthKey } from '../../../common/validators/is-month-key.validator';

export class PaymentListQueryDto extends PaginationQueryDto {
  @IsOptional() @IsUUID() studentId?: string;
  @IsOptional() @IsUUID() courseId?: string;
  @IsOptional() @IsIn(PAYMENT_STATUSES) status?: PaymentStatus;
  @IsOptional() @IsIn(PAYMENT_TYPES) paymentType?: PaymentType;
  @IsOptional() @IsMonthKey() month?: string;

  /** The students of one branch. */
  @IsOptional() @IsUUID() officeId?: string;

  /** With `month`: that month's monthly payments and every one-time payment, whatever its date, as the Payments page lists them. */
  @IsOptional() @Transform(({ value }) => value === true || value === 'true') @IsBoolean() withOneTime?: boolean;
}

/** Which records `GET /payments/summary` adds up. */
export class PaymentSummaryQueryDto {
  @IsOptional() @IsUUID() studentId?: string;
  @IsOptional() @IsUUID() courseId?: string;
  @IsOptional() @IsIn(PAYMENT_TYPES) paymentType?: PaymentType;
  @IsOptional() @IsMonthKey() month?: string;
}

export class StudentBalanceQueryDto {
  @IsUUID() studentId: string;
}

export class GroupMoneyQueryDto {
  @IsUUID() courseId: string;
}

export class TimelineQueryDto {
  @IsOptional() @IsUUID() studentId?: string;
  @IsOptional() @IsUUID() courseId?: string;
}
