import { ArrayMaxSize, IsArray, IsBoolean, IsUUID } from 'class-validator';
import type { MoveStudentInput } from '@edu/contracts';
import { IsIsoDate } from '../../../common/validators/is-iso-date.validator';

/** `POST /enrollments/:id/move` and its preview: see `MoveStudentInput` in `@edu/contracts`. */
export class MoveStudentDto implements MoveStudentInput {
  @IsIsoDate()
  lastDay: string;

  @IsUUID()
  courseId: string;

  @IsArray() @ArrayMaxSize(50) @IsUUID('all', { each: true })
  discountIds: string[];

  @IsBoolean()
  keepOwnFee: boolean;
}
