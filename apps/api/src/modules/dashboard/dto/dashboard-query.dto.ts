import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';

/** An empty `officeId=` means "All offices": no filter rather than an id. */
const emptyIsNone = ({ value }: { value: unknown }) => (value === '' ? undefined : value);

export class DashboardQueryDto {
  @IsOptional() @Transform(emptyIsNone) @IsUUID()
  officeId?: string;
}

export class RevenueTrendQueryDto extends DashboardQueryDto {
  @IsOptional()
  @Transform(({ value }) => Math.min(Math.max(Math.trunc(Number(value)), 1), 24))
  @IsInt() @Min(1) @Max(24)
  months?: number = 6;
}
