import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { ORG_STATUSES, ORG_TYPES, type OrgStatus, type OrgType } from '@edu/contracts';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';

export class OrganizationListQueryDto extends PaginationQueryDto {
  @IsOptional() @IsIn(ORG_TYPES) type?: OrgType;
  @IsOptional() @IsIn(ORG_STATUSES) status?: OrgStatus;
}

export class UpdateOrganizationDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(200)
  name?: string;

  @IsOptional() @IsString() @MaxLength(20)
  phone?: string | null;

  @IsOptional() @IsIn(ORG_STATUSES)
  status?: OrgStatus;
}
