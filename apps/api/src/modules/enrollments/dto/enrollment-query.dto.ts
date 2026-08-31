import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { ENROLLMENT_STATUSES, type EnrollmentStatus } from '@edu/contracts';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';

export class EnrollmentListQueryDto extends PaginationQueryDto {
  @IsOptional() @IsUUID()
  studentId?: string;

  @IsOptional() @IsUUID()
  courseId?: string;

  @IsOptional() @IsIn(ENROLLMENT_STATUSES)
  status?: EnrollmentStatus;
}
