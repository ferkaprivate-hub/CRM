import { IsEmail, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { LANGUAGES, type Language, THEMES, type Theme } from '@edu/contracts';
import { IsUzPhone } from '../../../common/validators/is-uz-phone.validator';
import { validationMessage } from '../../../common/i18n';

export class LoginDto {
  @IsString()
  @MaxLength(30)
  phone: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  password: string;
}

export class ChangePasswordDto {
  @IsString()
  @MaxLength(200)
  currentPassword: string;

  // 10 characters with no composition rules: length is what resists guessing,
  // and character-class rules mostly produce "Password1!".
  @IsString()
  @MinLength(10, { message: validationMessage('validation.passwordLength') })
  @MaxLength(200)
  newPassword: string;
}

export class SetupDto {
  @IsUzPhone()
  phone: string;

  @IsString()
  @MinLength(2)
  @MaxLength(200)
  fullName: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(255)
  email?: string;

  @IsString()
  @MinLength(10, { message: validationMessage('validation.passwordLength') })
  @MaxLength(200)
  password: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  setupToken?: string;
}

export class UpdateMeDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  fullName?: string;

  /** Public URL returned by the storage service. Null clears the avatar. */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  avatarUrl?: string | null;

  @IsOptional()
  @IsIn(LANGUAGES)
  language?: Language;

  @IsOptional()
  @IsIn(THEMES)
  theme?: Theme;
}
