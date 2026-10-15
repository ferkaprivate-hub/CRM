import { IsBoolean, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

/**
 * `cameraUrl` is write-only: it goes in with a room and never comes back out,
 * because it carries the camera's own username and password.
 */
export class CreateRoomDto {
  @IsString() @MinLength(1) @MaxLength(100)
  name: string;

  /** Required: a camera on a room nobody can place answers no question. */
  @IsUUID()
  officeId: string;

  @IsOptional() @IsBoolean()
  isActive?: boolean;

  @IsOptional() @IsString() @MaxLength(500)
  cameraUrl?: string | null;

  @IsOptional() @IsString() @MaxLength(200)
  cameraNote?: string | null;
}

export class UpdateRoomDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(100)
  name?: string;

  @IsOptional() @IsUUID()
  officeId?: string;

  @IsOptional() @IsBoolean()
  isActive?: boolean;

  @IsOptional() @IsString() @MaxLength(500)
  cameraUrl?: string | null;

  @IsOptional() @IsString() @MaxLength(200)
  cameraNote?: string | null;
}

/**
 * Try a URL before committing it to a room, or re-test the one a room already
 * has. Neither field is required on its own: a room being created has no id
 * yet, and a room being re-tested needs no URL.
 */
export class TestCameraDto {
  @IsOptional() @IsUUID()
  roomId?: string;

  @IsOptional() @IsString() @MaxLength(500)
  cameraUrl?: string | null;
}
