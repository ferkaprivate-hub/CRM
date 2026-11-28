import { Permission } from '../../common/decorators/access.decorator';
import { Controller, Get, Query } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { MAX_PAGE_SIZE, type DebtorsMode } from '@edu/contracts';
import { IsMonthKey } from '../../common/validators/is-month-key.validator';
import { DebtorsService } from './debtors.service';

class DebtorsQueryDto {
  /** Oylik (one month) or Jami (every month past its due date). */
  @IsOptional() @IsIn(['month', 'total'])
  mode?: DebtorsMode;

  /** The month Oylik shows; Jami ignores it. */
  @IsOptional() @IsMonthKey()
  month?: string;

  /**
   * The switch Jami replaced. A tab opened before the change still sends it on
   * every request, and the API's whitelist would refuse it, so it is accepted
   * and `true` is read as Jami.
   */
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  all?: boolean;

  @IsOptional() @IsUUID()
  courseId?: string;

  @IsOptional() @IsString() @MaxLength(100)
  search?: string;

  @IsOptional() @Transform(({ value }) => Number(value)) @IsInt() @Min(1)
  page?: number;

  @IsOptional()
  @Transform(({ value }) => Math.min(Number(value) || 25, MAX_PAGE_SIZE))
  @IsInt() @Min(1) @Max(MAX_PAGE_SIZE)
  pageSize?: number;
}

@Controller('debtors')
export class DebtorsController {
  constructor(private readonly service: DebtorsService) {}

  @Get()
  @Permission('debtors.view')
  find(@Query() { all, mode, ...query }: DebtorsQueryDto) {
    return this.service.find({ ...query, mode: mode ?? (all ? 'total' : 'month') });
  }

  /** A course centre's overdue students per group, for the Telegram warning. Empty at a school. */
  @Get('warnings')
  @Permission('debtors.view')
  warnings() {
    return this.service.warnings();
  }
}
