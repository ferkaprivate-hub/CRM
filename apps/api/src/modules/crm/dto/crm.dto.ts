import { Transform } from 'class-transformer';
import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { LANGUAGES, LEAD_SOURCES, LEAD_STATUS_COLORS, ORG_TYPES } from '@edu/contracts';
import type { Language, LeadSource, LeadStatusColor, OrgType } from '@edu/contracts';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { IsUzPhone } from '../../../common/validators/is-uz-phone.validator';

/** Trims what a person typed, so "  Aziza " and "Aziza" are the same lead. */
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** The public advert form. Every field is required; the form says so. */
export class PublicLeadDto {
  @IsIn(ORG_TYPES)
  orgType: OrgType;

  @Transform(trim) @IsString() @MinLength(2) @MaxLength(200)
  name: string;

  @Transform(trim) @IsString() @MinLength(2) @MaxLength(200)
  position: string;

  @IsUzPhone()
  phone: string;

  @Transform(trim) @IsString() @MinLength(2) @MaxLength(2000)
  message: string;

  /** The `c=` code from the advert link. Unknown codes are ignored, not refused. */
  @IsOptional() @IsString() @MaxLength(40)
  campaign?: string;

  /**
   * A honeypot. The form never shows it, so a person leaves it empty and a
   * script that fills every field does not. A lead that has it is dropped
   * without saying so, which gives a bot nothing to adapt to.
   */
  @IsOptional() @IsString() @MaxLength(200)
  website?: string;
}

export class LeadListQueryDto extends PaginationQueryDto {
  @IsOptional() @IsUUID()
  statusId?: string;

  @IsOptional() @IsUUID()
  assigneeId?: string;

  @IsOptional() @IsUUID()
  campaignId?: string;

  /** `none` finds the leads nobody has been given. */
  @IsOptional() @IsIn(['none'])
  assignee?: 'none';
}

export class UpdateLeadDto {
  @IsOptional() @IsUUID()
  statusId?: string;

  /** `null` takes the lead back. Owner only — the service enforces it. */
  @IsOptional() @IsUUID()
  assigneeId?: string | null;
}

export class CreateCommentDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(2000)
  body: string;
}

export class StatusDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(60)
  name: string;

  @IsIn(LEAD_STATUS_COLORS)
  color: LeadStatusColor;

  @IsOptional() @IsBoolean()
  isDefault?: boolean;
}

export class UpdateStatusDto {
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(60)
  name?: string;

  @IsOptional() @IsIn(LEAD_STATUS_COLORS)
  color?: LeadStatusColor;

  @IsOptional() @IsBoolean()
  isDefault?: boolean;
}

export class ReorderStatusesDto {
  @IsArray() @ArrayNotEmpty() @ArrayUnique() @IsUUID('all', { each: true })
  ids: string[];
}

export class CampaignDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(120)
  name: string;

  @IsIn(LEAD_SOURCES)
  source: LeadSource;
}

export class UpdateCampaignDto {
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(120)
  name?: string;

  @IsOptional() @IsIn(LEAD_SOURCES)
  source?: LeadSource;
}

export class CreateMemberDto {
  @Transform(trim) @IsString() @MinLength(2) @MaxLength(200)
  fullName: string;

  @IsUzPhone()
  phone: string;

  /** What they may do. Required: a team member with no role can do nothing. */
  @IsUUID()
  roleId: string;
}

export class SetMemberRoleDto {
  @IsUUID()
  roleId: string;
}

export class SetMemberStatusDto {
  @IsIn(['active', 'disabled'])
  status: 'active' | 'disabled';
}

/**
 * Turning a lead into a customer organization: what a registration would have
 * asked, prefilled from the lead in the browser and editable there. The same
 * limits as the registration form, since the same rows come out of it.
 */
export class CreateOrganizationFromLeadDto {
  @IsString() @MinLength(2) @MaxLength(200)
  orgName: string;

  @IsIn(ORG_TYPES)
  orgType: OrgType;

  @IsString() @MinLength(2) @MaxLength(200)
  fullName: string;

  @IsString() @MaxLength(100)
  position: string;

  @IsUzPhone()
  phone: string;

  @IsIn(LANGUAGES)
  language: Language;
}
