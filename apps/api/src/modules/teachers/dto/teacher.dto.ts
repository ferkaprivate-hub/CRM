import { ArrayMaxSize, IsArray, IsEmail, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { TEACHER_STATUSES, type TeacherStatus } from '@edu/contracts';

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
