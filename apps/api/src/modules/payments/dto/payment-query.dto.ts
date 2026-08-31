import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { PAYMENT_STATUSES, PAYMENT_TYPES, type PaymentStatus, type PaymentType } from '@edu/contracts';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { IsMonthKey } from '../../../common/validators/is-month-key.validator';

export class PaymentListQueryDto extends PaginationQueryDto {
  @IsOptional() @IsUUID() studentId?: string;
  @IsOptional() @IsUUID() courseId?: string;
  @IsOptional() @IsIn(PAYMENT_STATUSES) status?: PaymentStatus;
  @IsOptional() @IsIn(PAYMENT_TYPES) paymentType?: PaymentType;
  @IsOptional() @IsMonthKey() month?: string;
}

export class TimelineQueryDto {
  @IsOptional() @IsUUID() studentId?: string;
  @IsOptional() @IsUUID() courseId?: string;
}
