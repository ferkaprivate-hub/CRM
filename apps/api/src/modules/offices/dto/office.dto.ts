import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateOfficeDto {
  @IsString() @MinLength(1) @MaxLength(200)
  name: string;

  @IsOptional() @IsString() @MaxLength(1000)
  address?: string | null;

  @IsOptional() @IsString() @MaxLength(20)
  phone?: string | null;

  @IsOptional() @IsBoolean()
  isActive?: boolean;
}

export class UpdateOfficeDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(200)
  name?: string;

  @IsOptional() @IsString() @MaxLength(1000)
  address?: string | null;

  @IsOptional() @IsString() @MaxLength(20)
  phone?: string | null;

  @IsOptional() @IsBoolean()
  isActive?: boolean;
}
