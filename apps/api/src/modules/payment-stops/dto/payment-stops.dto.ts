import { IsBoolean, IsOptional, IsString, IsUUID, ValidateIf } from 'class-validator';
import type { GiveExtraTimeInput, UpdatePaymentStopsSettingsInput } from '@edu/contracts';
import { IsIsoDate } from '../../../common/validators/is-iso-date.validator';

export class GiveExtraTimeDto implements GiveExtraTimeInput {
  @IsString()
  @IsIsoDate()
  until: string;
}

export class UpdatePaymentStopsSettingsDto implements UpdatePaymentStopsSettingsInput {
  // Not `@IsOptional()`, which lets a null through as well.
  @ValidateIf((dto: UpdatePaymentStopsSettingsDto) => dto.enabled !== undefined)
  @IsBoolean()
  enabled?: boolean;

  /** Null gives the tasks back to the director. */
  @IsOptional()
  @IsUUID()
  assigneeId?: string | null;
}
