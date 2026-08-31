import { ArrayMaxSize, IsArray, IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * One idempotent PATCH replaces the six separate array-rewriting calls the old
 * Settings screen made. Each of those read the whole array, appended to it and
 * wrote it back, so two people editing settings at once silently discarded one
 * of their changes.
 *
 * Omitted fields are left untouched; a supplied array replaces its column
 * wholesale.
 */
export class UpdateSettingsDto {
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsString({ each: true }) @MaxLength(50, { each: true })
  paymentMethods?: string[];

  @IsOptional() @IsArray() @ArrayMaxSize(100) @IsString({ each: true }) @MaxLength(100, { each: true })
  groupLevels?: string[];

  @IsOptional() @IsArray() @ArrayMaxSize(200) @IsString({ each: true }) @MaxLength(100, { each: true })
  subjects?: string[];
}
