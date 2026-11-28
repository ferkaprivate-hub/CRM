import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  NotFoundException,
  Patch,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { Request, Response } from 'express';
import { normalizePhone } from '@edu/core';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Admin, Organization, User } from '../../database/entities';
import { AuthService, type LoginResult } from './auth.service';
import { CookieService, REFRESH_COOKIE } from './cookie.service';
import type { AuthenticatedPrincipal } from './jwt.types';
import { PasswordService } from './password.service';
import { ChangePasswordDto, LoginDto, SetupDto, UpdateMeDto } from './dto/auth.dto';
import { assertSafePassword } from './password-rules';
import { msg } from '../../common/i18n';
import { AnyActor, AnyUser } from '../../common/decorators/access.decorator';

@AnyUser()
@AnyActor()
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly cookies: CookieService,
    private readonly passwords: PasswordService,
    @InjectDataSource('admin') private readonly adminDataSource: DataSource,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Write the session cookies and return the body the client keeps. */
  private applySession(res: Response, result: LoginResult) {
    this.cookies.setAccess(res, result.accessToken, result.accessMaxAgeMs);
    this.cookies.setRefresh(res, result.refreshToken, result.refreshExpiresAt);
    this.cookies.setCsrf(res, result.csrfToken, result.accessMaxAgeMs);
    // The tokens themselves are never in the body — that is the point of
    // httpOnly. Only the CSRF token, which the client must echo, is returned.
    return { user: result.principal, csrfToken: result.csrfToken };
  }

  /**
   * Tight limit: this is the endpoint an attacker would use to guess passwords,
   * and a legitimate person does not sign in five times a minute.
   */
  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.login(dto.phone, dto.password, {
      userAgent: req.headers['user-agent'] ?? null,
      ip: req.ip ?? null,
    });
    return this.applySession(res, result);
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = req.cookies?.[REFRESH_COOKIE];
    if (!token) throw new UnauthorizedException(msg('auth.noSession'));

    try {
      const result = await this.auth.refresh(token, {
        userAgent: req.headers['user-agent'] ?? null,
        ip: req.ip ?? null,
      });
      return this.applySession(res, result);
    } catch (error) {
      // A dead refresh token means the cookies are useless; clearing them stops
      // the client retrying forever against a session that cannot come back.
      this.cookies.clearAll(res);
      throw error;
    }
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logout(req.cookies?.[REFRESH_COOKIE]);
    this.cookies.clearAll(res);
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logoutAll(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.logoutAll(principal.actorType, principal.id);
    this.cookies.clearAll(res);
  }

  /**
   * One query for what the old client fetched with two parallel round-trips
   * (the profile joined to its organization, plus a platform-admin check).
   */
  @Get('me')
  async me(@CurrentUser() principal: AuthenticatedPrincipal) {
    const loaded = await this.auth.loadPrincipal(principal.actorType, principal.id);
    if (!loaded) throw new UnauthorizedException(msg('generic.unauthenticated'));

    // The organization comes back in the same response. The old client fetched
    // the profile joined to organizations AND a separate platform-admin check
    // in parallel on every session change; this is the one request that
    // replaces both.
    const organization = loaded.auth.organizationId
      ? await this.adminDataSource
          .getRepository(Organization)
          .findOne({ where: { id: loaded.auth.organizationId } })
      : null;

    return {
      id: loaded.auth.id,
      actorType: loaded.auth.actorType,
      organizationId: loaded.auth.organizationId,
      fullName: loaded.profile.fullName,
      phone: loaded.profile.phone,
      mustChangePassword: loaded.profile.mustChangePassword,
      role: loaded.auth.role,
      adminRole: loaded.auth.adminRole,
      grants: loaded.auth.grants,
      isDirector: loaded.auth.isDirector,
      // The stored value is already a public URL from the storage service;
      // exposing it as `avatarUrl` keeps key-to-URL logic out of the browser.
      avatarUrl: loaded.profile.avatarImageId,
      language: loaded.profile.language,
      theme: loaded.profile.theme,
      organization: organization
        ? {
            id: organization.id,
            name: organization.name,
            type: organization.type,
            phone: organization.phone,
            status: organization.status,
            logoUpdatedAt: organization.logoUpdatedAt?.toISOString() ?? null,
          }
        : null,
    };
  }

  @Patch('me')
  async updateMe(@CurrentUser() principal: AuthenticatedPrincipal, @Body() dto: UpdateMeDto) {
    const repo = this.adminDataSource.getRepository(
      principal.actorType === 'user' ? User : Admin,
    );
    const patch: Record<string, unknown> = {};
    if (dto.fullName !== undefined) patch.fullName = dto.fullName;
    // Stored in the avatar column; surfaced back as `avatarUrl`.
    if (dto.avatarUrl !== undefined) patch.avatarImageId = dto.avatarUrl;
    if (dto.language !== undefined) patch.language = dto.language;
    if (dto.theme !== undefined) patch.theme = dto.theme;
    if (Object.keys(patch).length > 0) await repo.update(principal.id, patch);
    return this.me(principal);
  }

  @Post('me/password')
  @HttpCode(HttpStatus.NO_CONTENT)
  async changePassword(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() dto: ChangePasswordDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.changePassword(
      principal.actorType,
      principal.id,
      dto.currentPassword,
      dto.newPassword,
    );
    // Every session was just revoked, including this one.
    this.cookies.clearAll(res);
  }

  /** Tells the unauthenticated client whether to show the first-run setup screen. */
  @Public()
  @Get('bootstrap')
  async bootstrap() {
    return { needsSetup: await this.auth.needsSetup() };
  }

  /**
   * Creates the very first platform admin.
   *
   * Gone the moment one exists, and additionally gated by SETUP_TOKEN — an
   * open "create an administrator" endpoint is a total compromise if the app is
   * ever reachable before someone completes setup.
   */
  @Public()
  @Throttle({ default: { limit: 3, ttl: 3_600_000 } })
  @Post('setup')
  @HttpCode(HttpStatus.CREATED)
  async setup(@Body() dto: SetupDto, @Res({ passthrough: true }) res: Response) {
    if (!(await this.auth.needsSetup())) {
      throw new NotFoundException();
    }
    if (this.env.SETUP_TOKEN && dto.setupToken !== this.env.SETUP_TOKEN) {
      throw new BadRequestException(msg('auth.invalidSetupToken'));
    }

    assertSafePassword(dto.password, dto.phone);
    const repo = this.adminDataSource.getRepository(Admin);
    const admin = repo.create({
      phone: normalizePhone(dto.phone),
      fullName: dto.fullName,
      email: dto.email ?? null,
      passwordHash: await this.passwords.hash(dto.password),
      status: 'active',
    });
    await repo.save(admin);

    const result = await this.auth.login(dto.phone, dto.password, {});
    return this.applySession(res, result);
  }
}
