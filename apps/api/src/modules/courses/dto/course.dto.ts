import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  Matches,
  MinLength,
} from 'class-validator';
import { LANGUAGES, type Language } from '@edu/contracts';
import { validationMessage } from '../../../common/i18n';
import { IsIsoDate } from '../../../common/validators/is-iso-date.validator';

export class CreateCourseDto {
  @IsString() @MinLength(1) @MaxLength(200)
  name: string;

  @IsOptional() @IsString() @MaxLength(2000)
  description?: string | null;

  @IsOptional() @IsString() @MaxLength(100)
  level?: string | null;

  @IsOptional() @IsString() @MaxLength(100)
  subject?: string | null;

  @IsOptional() @IsUUID()
  teacherId?: string | null;

  @IsOptional() @IsString() @MaxLength(500)
  schedule?: string | null;

  @IsOptional() @IsInt() @Min(1) @Max(10000)
  capacity?: number | null;

  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  monthlyFee: number;

  @IsOptional() @IsIsoDate()
  startDate?: string | null;

  @IsOptional() @IsIsoDate()
  endDate?: string | null;

  @IsOptional() @IsBoolean()
  isActive?: boolean;

  @IsOptional() @IsUUID()
  officeId?: string | null;

  /** A course centre's lesson days, ISO weekdays (1 = Monday); required on a new group, dropped at a school. */
  @IsOptional() @IsArray() @ArrayMaxSize(7) @IsInt({ each: true }) @Min(1, { each: true }) @Max(7, { each: true })
  billingWeekdays?: number[];

  /** The group's Telegram chat for overdue warnings; empty clears it. */
  @IsOptional() @IsString() @Matches(/^(-?\d{5,20})?$/, { message: validationMessage('validation.chatId') })
  telegramChatId?: string | null;

  /** The parents' Telegram chat for the 21:00 attendance table; empty clears it. */
  @IsOptional() @IsString() @Matches(/^(-?\d{5,20})?$/, { message: validationMessage('validation.chatId') })
  parentsChatId?: string | null;

  /** The language of that table. */
  @IsOptional() @IsIn(LANGUAGES)
  reportLanguage?: Language;
}

export class UpdateCourseDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(200)
  name?: string;

  @IsOptional() @IsString() @MaxLength(2000)
  description?: string | null;

  @IsOptional() @IsString() @MaxLength(100)
  level?: string | null;

  @IsOptional() @IsString() @MaxLength(100)
  subject?: string | null;

  @IsOptional() @IsUUID()
  teacherId?: string | null;

  @IsOptional() @IsString() @MaxLength(500)
  schedule?: string | null;

  @IsOptional() @IsInt() @Min(1) @Max(10000)
  capacity?: number | null;

  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  monthlyFee?: number;

  @IsOptional() @IsIsoDate()
  startDate?: string | null;

  @IsOptional() @IsIsoDate()
  endDate?: string | null;

  @IsOptional() @IsBoolean()
  isActive?: boolean;

  @IsOptional() @IsUUID()
  officeId?: string | null;

  /** A course centre's lesson days, ISO weekdays (1 = Monday); required on a new group, dropped at a school. */
  @IsOptional() @IsArray() @ArrayMaxSize(7) @IsInt({ each: true }) @Min(1, { each: true }) @Max(7, { each: true })
  billingWeekdays?: number[];

  /** The group's Telegram chat for overdue warnings; empty clears it. */
  @IsOptional() @IsString() @Matches(/^(-?\d{5,20})?$/, { message: validationMessage('validation.chatId') })
  telegramChatId?: string | null;

  /** The parents' Telegram chat for the 21:00 attendance table; empty clears it. */
  @IsOptional() @IsString() @Matches(/^(-?\d{5,20})?$/, { message: validationMessage('validation.chatId') })
  parentsChatId?: string | null;

  /** The language of that table. */
  @IsOptional() @IsIn(LANGUAGES)
  reportLanguage?: Language;
}
