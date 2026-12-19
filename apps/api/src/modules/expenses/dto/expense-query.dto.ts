import { IsIn, IsOptional, IsString, IsUUID, MaxLength, ValidateIf } from 'class-validator';
import { EXPENSE_CATEGORIES, type ExpenseCategory, NO_OFFICE } from '@edu/contracts';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { IsMonthKey } from '../../../common/validators/is-month-key.validator';

/** A branch's id, or `none` for the expenses that have no branch. */
const isBranch = (query: { officeId?: string }) => query.officeId !== NO_OFFICE;

export class ExpenseListQueryDto extends PaginationQueryDto {
  @IsOptional() @IsMonthKey()
  month?: string;

  @IsOptional() @ValidateIf(isBranch) @IsUUID()
  officeId?: string;

  @IsOptional() @IsIn(EXPENSE_CATEGORIES)
  category?: ExpenseCategory;
}

/** Which expenses `GET /expenses/summary` adds up: the list's own filters, every page of it. */
export class ExpenseSummaryQueryDto {
  @IsOptional() @IsMonthKey()
  month?: string;

  @IsOptional() @ValidateIf(isBranch) @IsUUID()
  officeId?: string;

  @IsOptional() @IsString() @MaxLength(100)
  search?: string;
}
