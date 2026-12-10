import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { DownloadLinkController } from './download-link.controller';
import { DownloadLinkService } from './download-link.service';
import { LoginPauseService } from './login-pause.service';
import { CookieService } from './cookie.service';
import { PasswordService } from './password.service';
import { RefreshTokenService } from './refresh-token.service';

@Global()
@Module({
  imports: [JwtModule.register({})],
  controllers: [AuthController, DownloadLinkController],
  providers: [AuthService, PasswordService, RefreshTokenService, CookieService, LoginPauseService, DownloadLinkService],
  exports: [AuthService, PasswordService, RefreshTokenService, CookieService, DownloadLinkService],
})
export class AuthModule {}
