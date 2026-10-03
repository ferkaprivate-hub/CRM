import { ArrayMaxSize, IsArray, IsEmail, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { TEACHER_STATUSES, USER_STATUSES, type TeacherStatus, type UserStatus } from '@edu/contracts';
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
