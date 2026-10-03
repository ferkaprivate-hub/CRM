import { Permission } from '../../common/decorators/access.decorator';
import { Controller, Get, Query } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { MAX_PAGE_SIZE } from '@edu/contracts';
import { IsMonthKey } from '../../common/validators/is-month-key.validator';
import { DebtorsService } from './debtors.service';

class DebtorsQueryDto {
  @IsOptional() @IsMonthKey()
  month?: string;

  /** Expand every month rather than just the current one. Capped server-side. */
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  all?: boolean;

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
  find(@Query() query: DebtorsQueryDto) {
    return this.service.find(query);
  }
}
