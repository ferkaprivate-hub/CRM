import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** Unknown permission strings are dropped by the service, not refused here. */
export class RoleBodyDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(80)
  name: string;

  @IsArray() @ArrayMaxSize(200) @IsString({ each: true }) @MaxLength(60, { each: true })
  permissions: string[];
}

export class UpdateRoleBodyDto {
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(80)
  name?: string;

  @IsOptional() @IsArray() @ArrayMaxSize(200) @IsString({ each: true }) @MaxLength(60, { each: true })
  permissions?: string[];
}

export class AssignRoleDto {
  @IsUUID()
  roleId: string;
}
