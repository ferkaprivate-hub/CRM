import { IsIn, IsNumber, IsOptional, IsString, IsUUID, MaxLength, Min, MinLength } from 'class-validator';
import { EXPENSE_CATEGORIES, type ExpenseCategory } from '@edu/contracts';
import { IsIsoDate } from '../../../common/validators/is-iso-date.validator';

export class CreateExpenseDto {
  @IsIn(EXPENSE_CATEGORIES)
  category: ExpenseCategory;

  @IsString() @MinLength(1) @MaxLength(2000)
  description: string;

  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  amount: number;

  @IsIsoDate()
  expenseDate: string;

  @IsOptional() @IsString() @MaxLength(200)
  vendor?: string | null;

  /** The branch it belongs to; null for none. */
  @IsOptional() @IsUUID()
  officeId?: string | null;
}

export class UpdateExpenseDto {
  @IsOptional() @IsIn(EXPENSE_CATEGORIES)
  category?: ExpenseCategory;

  @IsOptional() @IsString() @MinLength(1) @MaxLength(2000)
  description?: string;

  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  amount?: number;

  @IsOptional() @IsIsoDate()
  expenseDate?: string;

  @IsOptional() @IsString() @MaxLength(200)
  vendor?: string | null;

  /** The branch it belongs to; null for none. */
  @IsOptional() @IsUUID()
  officeId?: string | null;
}
