import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { validationMessage } from '../../../common/i18n';

/**
 * Each list is trimmed and de-duplicated (ignoring case) before it is checked,
 * so "Cash" and " cash" cannot both end up as payment types; an empty entry is
 * refused rather than saved as a blank option.
 */
const tidyList = ({ value }: { value: unknown }) => {
  if (!Array.isArray(value)) return value;
  const seen = new Set<string>();
  const out: unknown[] = [];
  for (const item of value) {
    if (typeof item !== 'string') {
      out.push(item);
      continue;
    }
    const v = item.trim();
    const key = v.toLowerCase();
    if (v && seen.has(key)) continue;
    seen.add(key);
    out.push(v);
  }
  return out;
};

export class UpdateSettingsDto {
  // 30, not 50: a payment's own method column takes 30, so a longer type could
  // be offered but never recorded.
  @IsOptional() @Transform(tidyList) @IsArray() @ArrayMaxSize(50) @IsString({ each: true })
  @MinLength(1, { each: true, message: validationMessage('settings.emptyEntry') }) @MaxLength(30, { each: true })
  paymentMethods?: string[];

  @IsOptional() @Transform(tidyList) @IsArray() @ArrayMaxSize(100) @IsString({ each: true })
  @MinLength(1, { each: true, message: validationMessage('settings.emptyEntry') }) @MaxLength(100, { each: true })
  groupLevels?: string[];

  @IsOptional() @Transform(tidyList) @IsArray() @ArrayMaxSize(200) @IsString({ each: true })
  @MinLength(1, { each: true, message: validationMessage('settings.emptyEntry') }) @MaxLength(100, { each: true })
  subjects?: string[];
}
