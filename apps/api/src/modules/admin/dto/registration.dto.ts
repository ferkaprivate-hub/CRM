import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import {
  LANGUAGES,
  ORG_TYPES,
  REGISTRATION_STATUSES,
  type Language,
  type OrgType,
  type RegistrationStatus,
} from '@edu/contracts';
import { IsUzPhone } from '../../../common/validators/is-uz-phone.validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';

export class CreateRegistrationDto {
  @IsIn(ORG_TYPES)
  orgType: OrgType;

  @IsString() @MinLength(2) @MaxLength(200)
  fullName: string;

  @IsUzPhone()
  phone: string;

  @IsOptional() @IsString() @MaxLength(100)
  position?: string;

  @IsString() @MinLength(2) @MaxLength(200)
  orgName: string;

  /** The language the form was shown in; the approval SMS is sent in it. */
  @IsOptional() @IsIn(LANGUAGES)
  language?: Language;
}

export class RegistrationListQueryDto extends PaginationQueryDto {
  @IsOptional() @IsIn(REGISTRATION_STATUSES)
  status?: RegistrationStatus;
}

export class RejectRegistrationDto {
  @IsOptional() @IsString() @MaxLength(1000)
  reason?: string;
}
