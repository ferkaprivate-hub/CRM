import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { CookieService } from './cookie.service';
import { PasswordService } from './password.service';
import { RefreshTokenService } from './refresh-token.service';

@Global()
@Module({
  imports: [JwtModule.register({})],
  controllers: [AuthController],
  providers: [AuthService, PasswordService, RefreshTokenService, CookieService],
  exports: [AuthService, PasswordService, RefreshTokenService, CookieService],
})
export class AuthModule {}
