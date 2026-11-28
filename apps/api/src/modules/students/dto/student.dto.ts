import {
  ArrayMaxSize, IsArray, IsEmail, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength,
} from 'class-validator';
import { GENDERS, STUDENT_STATUSES, type Gender, type StudentStatus } from '@edu/contracts';
import { IsIsoDate } from '../../../common/validators/is-iso-date.validator';

export class CreateStudentDto {
  @IsString() @MinLength(1) @MaxLength(100)
  firstName: string;

  @IsString() @MinLength(1) @MaxLength(100)
  lastName: string;

  @IsOptional() @IsEmail() @MaxLength(255)
  email?: string | null;

  /** With + and the country code; checked and stored as E.164 by StudentsService. */
  @IsOptional() @IsString() @MaxLength(30)
  phone?: string | null;

  @IsOptional() @IsIsoDate()
  dateOfBirth?: string | null;

  @IsOptional() @IsIn(GENDERS)
  gender?: Gender | null;

  @IsOptional() @IsString() @MaxLength(1000)
  address?: string | null;

  @IsOptional() @IsString() @MaxLength(200)
  guardianName?: string | null;

  /** Same rule as `phone`. */
  @IsOptional() @IsString() @MaxLength(30)
  guardianPhone?: string | null;

  @IsOptional() @IsIn(STUDENT_STATUSES)
  status?: StudentStatus;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string | null;

  @IsOptional() @IsUUID()
  officeId?: string | null;

  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsString({ each: true })
  subjects?: string[];

  /** Public URL returned by the storage service; null clears it. */
  @IsOptional() @IsString() @MaxLength(500)
  photoUrl?: string | null;
}

export class UpdateStudentDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(100)
  firstName?: string;

  @IsOptional() @IsString() @MinLength(1) @MaxLength(100)
  lastName?: string;

  @IsOptional() @IsEmail() @MaxLength(255)
  email?: string | null;

  /** With + and the country code; checked and stored as E.164 by StudentsService. */
  @IsOptional() @IsString() @MaxLength(30)
  phone?: string | null;

  @IsOptional() @IsIsoDate()
  dateOfBirth?: string | null;

  @IsOptional() @IsIn(GENDERS)
  gender?: Gender | null;

  @IsOptional() @IsString() @MaxLength(1000)
  address?: string | null;

  @IsOptional() @IsString() @MaxLength(200)
  guardianName?: string | null;

  /** Same rule as `phone`. */
  @IsOptional() @IsString() @MaxLength(30)
  guardianPhone?: string | null;

  @IsOptional() @IsIn(STUDENT_STATUSES)
  status?: StudentStatus;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string | null;

  @IsOptional() @IsUUID()
  officeId?: string | null;

  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsString({ each: true })
  subjects?: string[];

  /** Public URL returned by the storage service; null clears it. */
  @IsOptional() @IsString() @MaxLength(500)
  photoUrl?: string | null;
}
