import { IsEmail, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { USER_STATUSES, type UserRole, type UserStatus } from '@edu/contracts';

const STAFF_ROLES = ['admin', 'member'] as const;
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

  // Teacher sign-ins are managed from the Teachers page, never from Staff.
  @IsOptional() @IsIn(STAFF_ROLES)
  role?: UserRole;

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

  // Teacher sign-ins are managed from the Teachers page, never from Staff.
  @IsOptional() @IsIn(STAFF_ROLES)
  role?: UserRole;

  @IsOptional() @IsUUID()
  officeId?: string | null;

  @IsOptional() @IsIn(USER_STATUSES)
  status?: UserStatus;
}
