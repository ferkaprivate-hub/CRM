import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { STUDENT_STATUSES, type StudentStatus } from '@edu/contracts';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';

export class StudentListQueryDto extends PaginationQueryDto {
  @IsOptional() @IsIn(STUDENT_STATUSES)
  status?: StudentStatus;

  @IsOptional() @IsUUID()
  officeId?: string;
}
