import { ArrayMaxSize, IsArray, IsEmail, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { TEACHER_STATUSES, USER_STATUSES, type TeacherStatus, type UserStatus } from '@edu/contracts';
import { IsIsoDate } from '../../../common/validators/is-iso-date.validator';
import { IsUzPhone } from '../../../common/validators/is-uz-phone.validator';

export class CreateTeacherDto {
  @IsString() @MinLength(1) @MaxLength(100)
  firstName: string;

  @IsString() @MinLength(1) @MaxLength(100)
  lastName: string;

  @IsOptional() @IsEmail() @MaxLength(255)
  email?: string | null;

  @IsOptional() @IsString() @MaxLength(20)
  phone?: string | null;

  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsString({ each: true })
  subjects?: string[];

  @IsOptional() @IsIn(TEACHER_STATUSES)
  status?: TeacherStatus;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string | null;

  /** The first working day; today when omitted. */
  @IsOptional() @IsIsoDate()
  startedOn?: string | null;

  /**
   * Course centres: the salary tariff from this month (absent = unchanged,
   * null = none). Needs `salaries.tariffs`, checked by the controller.
   */
  @IsOptional() @IsUUID()
  salaryTariffId?: string | null;
}

export class UpdateTeacherDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(100)
  firstName?: string;

  @IsOptional() @IsString() @MinLength(1) @MaxLength(100)
  lastName?: string;

  @IsOptional() @IsEmail() @MaxLength(255)
  email?: string | null;

  @IsOptional() @IsString() @MaxLength(20)
  phone?: string | null;

  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsString({ each: true })
  subjects?: string[];

  @IsOptional() @IsIn(TEACHER_STATUSES)
  status?: TeacherStatus;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string | null;

  /** Coming back (inactive → active): the new start. Otherwise corrects the current period's start. */
  @IsOptional() @IsIsoDate()
  startedOn?: string | null;

  /** Leaving (active → inactive): the last working day, today when omitted. Otherwise corrects it. */
  @IsOptional() @IsIsoDate()
  leftOn?: string | null;

  @IsOptional() @IsUUID()
  salaryTariffId?: string | null;
}

/** Optional: defaults to the teacher's own phone number. */
export class CreateTeacherAccountDto {
  @IsOptional() @IsUzPhone()
  phone?: string;

  /** Omit to give the school's built-in Teacher role. */
  @IsOptional() @IsUUID()
  roleId?: string;
}

export class UpdateTeacherAccountDto {
  @IsIn(USER_STATUSES)
  status: UserStatus;
}
