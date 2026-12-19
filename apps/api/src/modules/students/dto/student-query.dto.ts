import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { STUDENT_STATUSES, type StudentStatus } from '@edu/contracts';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';

export class StudentListQueryDto extends PaginationQueryDto {
  @IsOptional() @IsIn(STUDENT_STATUSES)
  status?: StudentStatus;

  @IsOptional() @IsUUID()
  officeId?: string;

  /** Only students who are not in this group now: the ones that can be added to it. */
  @IsOptional() @IsUUID()
  notInCourseId?: string;
}
