import type { ActorType, Language, Theme } from './enums';
import type { AdminDto, OrganizationDto, UserDto } from './resources';

/**
 * Authentication contract.
 *
 * There is no token in any of these shapes. Access and refresh tokens live in
 * httpOnly cookies and are never readable from JavaScript — that is the point
 * of the scheme, and a `token` field here would quietly undo it.
 */

export interface LoginDto {
  /** A phone number, or the literal email for accounts that have one. */
  identifier: string;
  password: string;
}

/**
 * Who the caller is. One request replaces the two parallel lookups the browser
 * used to make on every session change.
 */
export interface MeDto {
  actorType: ActorType;
  user: UserDto | null;
  admin: AdminDto | null;
  organization: OrganizationDto | null;
  /**
   * Kept for the client's existing branch on platform-admin vs org user.
   * Equivalent to `actorType === 'admin'`.
   */
  isPlatformAdmin: boolean;
}

export interface UpdateMeDto {
  fullName?: string;
  position?: string;
  email?: string | null;
  language?: Language;
  theme?: Theme;
}

export interface ChangePasswordDto {
  /**
   * Required. The pre-rewrite flow let a signed-in session set a new password
   * without proving it knew the old one, so a borrowed unlocked browser was
   * enough to take an account over permanently.
   */
  currentPassword: string;
  newPassword: string;
}

/** Told to the login screen before anyone has signed in. */
export interface BootstrapDto {
  /** True only while the platform has zero admins — gates the setup screen. */
  needsSetup: boolean;
}

export interface SetupDto {
  /** Must match `SETUP_TOKEN`; without it the endpoint is not usable. */
  setupToken: string;
  phone: string;
  fullName: string;
  password: string;
  email?: string | null;
}

export interface AvatarUploadResultDto {
  avatarUrl: string;
}
