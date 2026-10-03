import { IsEmail, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { USER_STATUSES, type UserStatus } from '@edu/contracts';
import { IsUzPhone } from '../../../common/validators/is-uz-phone.validator';

export class CreateStaffDto {
  @IsUzPhone()
  phone: string;

  @IsString() @MinLength(2) @MaxLength(200)
  fullName: string;

  @IsOptional() @IsEmail() @MaxLength(255)
  email?: string | null;

  @IsOptional() @IsString() @MaxLength(100)
  position?: string | null;

  /** What they may do. Required: an account with no role can do nothing. */
  @IsUUID()
  roleId: string;

  @IsOptional() @IsUUID()
  officeId?: string | null;

  /** Omit to have one generated and returned once. */
  @IsOptional() @IsString() @MinLength(10) @MaxLength(200)
  password?: string;
}

export class UpdateStaffDto {
  @IsOptional() @IsUzPhone()
  phone?: string;

  @IsOptional() @IsString() @MinLength(2) @MaxLength(200)
  fullName?: string;

  @IsOptional() @IsEmail() @MaxLength(255)
  email?: string | null;

  @IsOptional() @IsString() @MaxLength(100)
  position?: string | null;

  @IsOptional() @IsUUID()
  roleId?: string;

  @IsOptional() @IsUUID()
  officeId?: string | null;

  @IsOptional() @IsIn(USER_STATUSES)
  status?: UserStatus;
}
