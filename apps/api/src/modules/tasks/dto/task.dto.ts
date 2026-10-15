import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { TASK_STATUSES, type TaskStatus } from '@edu/contracts';
import { IsIsoDate } from '../../../common/validators/is-iso-date.validator';

export class CreateTaskDto {
  @IsString() @MinLength(1) @MaxLength(2000)
  description: string;

  @IsUUID()
  assigneeId: string;

  @IsOptional() @IsIsoDate()
  dueDate?: string | null;

  @IsOptional() @IsUUID()
  studentId?: string | null;
}

export class UpdateTaskDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(2000)
  description?: string;

  @IsOptional() @IsUUID()
  assigneeId?: string;

  @IsOptional() @IsIsoDate()
  dueDate?: string | null;

  @IsOptional() @IsIn(TASK_STATUSES)
  status?: TaskStatus;
}

export class TaskQueryDto {
  @IsOptional() @IsUUID()
  assigneeId?: string;

  @IsOptional() @IsUUID()
  studentId?: string;

  @IsOptional() @IsIn(TASK_STATUSES)
  status?: TaskStatus;

  /**
   * `true` for work still to do, `false` for history, absent for both.
   * Arrives as a query string, so it is coerced here rather than trusted.
   */
  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : undefined))
  open?: boolean;
}
