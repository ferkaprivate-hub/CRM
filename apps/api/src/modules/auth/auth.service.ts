import { randomBytes } from 'node:crypto';
import {
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { normalizePhone } from '@edu/core';
import type { ActorType, AdminRole, Grants, Language, OrgType, Theme, UserRole } from '@edu/contracts';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';
import { Admin, AdminRole as AdminRoleEntity, Organization, User } from '../../database/entities';
import type { AccessTokenPayload } from './jwt.types';
import { PasswordService } from './password.service';
import { RefreshTokenService } from './refresh-token.service';
import { LoginPauseService } from './login-pause.service';
import { assertSafePassword } from './password-rules';
import { msg } from '../../common/i18n';

export interface LoginResult {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
  csrfToken: string;
  accessMaxAgeMs: number;
  principal: {
    id: string;
    actorType: ActorType;
    organizationId: string | null;
    fullName: string;
    phone: string;
    mustChangePassword: boolean;
  };
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    /**
     * The ADMIN connection, deliberately.
     *
     * `users` is RLS-scoped by `app.org_id`, but logging in has to find someone
     * by phone *before* we know which organization they belong to. On the
     * ordinary `crm_app` connection that lookup would match zero rows and every
     * login would fail. The same applies to refresh-token lookups.
     */
    @InjectDataSource('admin') private readonly adminDataSource: DataSource,
    private readonly jwt: JwtService,
    private readonly passwords: PasswordService,
    private readonly refreshTokens: RefreshTokenService,
    private readonly loginPause: LoginPauseService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Milliseconds for a `15m` / `30d` style duration string. */
  static durationMs(value: string): number {
    const match = /^(\d+)\s*(ms|s|m|h|d)$/.exec(value.trim());
    if (!match) throw new Error(`Invalid duration: ${value}`);
    const n = Number(match[1]);
    const unit = match[2];
    const factors: Record<string, number> = {
      ms: 1,
      s: 1000,
      m: 60_000,
      h: 3_600_000,
      d: 86_400_000,
    };
    return n * factors[unit];
  }

  private get accessTtlMs(): number {
    return AuthService.durationMs(this.env.JWT_ACCESS_TTL);
  }

  private get refreshTtlMs(): number {
    return AuthService.durationMs(this.env.JWT_REFRESH_TTL);
  }

  private signAccessToken(payload: AccessTokenPayload): string {
    return this.jwt.sign(payload, {
      secret: this.env.JWT_ACCESS_SECRET,
      // Seconds rather than the raw "15m" string: `expiresIn` is typed as a
      // template-literal union, and we already parse the duration anyway, so
      // there is exactly one place that interprets it.
      expiresIn: Math.floor(this.accessTtlMs / 1000),
    });
  }

  verifyAccessToken(token: string): AccessTokenPayload {
    return this.jwt.verify<AccessTokenPayload>(token, { secret: this.env.JWT_ACCESS_SECRET });
  }

  /**
   * Look an identity up by phone, checking org users first and then platform
   * admins. Cross-table uniqueness is enforced in the services that create
   * accounts, since a database constraint cannot span two tables.
   */
  private async findPrincipalByPhone(
    phone: string,
  ): Promise<{ kind: ActorType; user?: User; admin?: Admin } | null> {
    const normalized = normalizePhone(phone);

    const user = await this.adminDataSource
      .getRepository(User)
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.phone = :phone', { phone: normalized })
      .getOne();
    if (user) return { kind: 'user', user };

    const admin = await this.adminDataSource
      .getRepository(Admin)
      .createQueryBuilder('admin')
      .addSelect('admin.passwordHash')
      .where('admin.phone = :phone', { phone: normalized })
      .getOne();
    if (admin) return { kind: 'admin', admin };

    return null;
  }

  async login(
    phone: string,
    password: string,
    meta: { userAgent?: string | null; ip?: string | null } = {},
  ): Promise<LoginResult> {
    // A phone with 10 wrong passwords in 15 minutes is paused, the right
    // password included, whatever address the attempts come from.
    this.loginPause.assertOpen(phone);
    const found = await this.findPrincipalByPhone(phone);

    // One message and one timing profile for "no such account" and "wrong
    // password" alike, so login cannot be used to enumerate who has an account.
    const genericFailure = new UnauthorizedException(msg('auth.badCredentials'));

    if (!found) {
      // Burn comparable time so a missing account is not measurably faster.
      await this.passwords.verify(
        '$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHR2YWx1ZQ$0000000000000000000000000000000000000000000',
        password,
      );
      this.loginPause.failed(phone);
      throw genericFailure;
    }

    const record = found.kind === 'user' ? found.user! : found.admin!;
    const ok = await this.passwords.verify(record.passwordHash, password);
    if (!ok) {
      this.loginPause.failed(phone);
      throw genericFailure;
    }
    this.loginPause.succeeded(phone);

    if (record.status === 'disabled') {
      throw new ForbiddenException(msg('auth.accountDisabled'));
    }

    let organizationId: string | null = null;
    if (found.kind === 'user') {
      organizationId = found.user!.organizationId;
      const org = await this.adminDataSource
        .getRepository(Organization)
        .findOne({ where: { id: organizationId } });
      if (!org) throw genericFailure;
      if (org.status === 'suspended') {
        throw new ForbiddenException(msg('auth.orgSuspended'));
      }
    }

    await this.adminDataSource
      .getRepository(found.kind === 'user' ? User : Admin)
      .update(record.id, { lastLoginAt: new Date() });

    return this.issueSession(
      { id: record.id, actorType: found.kind, organizationId, tokenVersion: record.tokenVersion },
      {
        fullName: record.fullName,
        phone: record.phone,
        mustChangePassword: found.kind === 'user' ? found.user!.mustChangePassword : false,
      },
      meta,
    );
  }

  private async issueSession(
    principal: {
      id: string;
      actorType: ActorType;
      organizationId: string | null;
      tokenVersion: number;
    },
    profile: { fullName: string; phone: string; mustChangePassword: boolean },
    meta: { userAgent?: string | null; ip?: string | null },
    familyId?: string,
  ): Promise<LoginResult> {
    const accessToken = this.signAccessToken({
      sub: principal.id,
      actor: principal.actorType,
      orgId: principal.organizationId,
      ver: principal.tokenVersion,
    });

    const refresh = await this.refreshTokens.issue({
      actorType: principal.actorType,
      actorId: principal.id,
      ttlMs: this.refreshTtlMs,
      familyId,
      userAgent: meta.userAgent,
      ip: meta.ip,
    });

    return {
      accessToken,
      refreshToken: refresh.token,
      refreshExpiresAt: refresh.expiresAt,
      csrfToken: randomBytes(24).toString('base64url'),
      accessMaxAgeMs: this.accessTtlMs,
      principal: {
        id: principal.id,
        actorType: principal.actorType,
        organizationId: principal.organizationId,
        fullName: profile.fullName,
        phone: profile.phone,
        mustChangePassword: profile.mustChangePassword,
      },
    };
  }

  /**
   * Exchange a refresh token for a new pair.
   *
   * Rotation means the presented token is consumed. Presenting a consumed token
   * again is either a replay of a stolen token or a race between the caller's
   * own parallel requests; the grace window in RefreshTokenService separates
   * those two, and anything outside it revokes the entire family.
   */
  async refresh(
    token: string,
    meta: { userAgent?: string | null; ip?: string | null } = {},
  ): Promise<LoginResult> {
    const validation = await this.refreshTokens.validate(token);

    if (validation.outcome === 'reused') {
      await this.refreshTokens.revokeFamily(
        validation.record.familyId,
        'refresh token replayed outside the grace window',
      );
      throw new UnauthorizedException(msg('auth.sessionExpired'));
    }

    if (validation.outcome !== 'valid' && validation.outcome !== 'grace') {
      throw new UnauthorizedException(msg('auth.sessionExpired'));
    }

    const record = validation.record;
    const principal = await this.loadPrincipal(record.actorType, record.actorId);
    if (!principal) throw new UnauthorizedException(msg('auth.sessionInvalid'));

    // Inside the grace window the token was already rotated; issuing another
    // successor would fork the family, so the caller simply gets a fresh access
    // token against the same refresh chain.
    if (validation.outcome === 'grace') {
      return this.issueSession(principal.auth, principal.profile, meta, record.familyId);
    }

    const next = await this.refreshTokens.rotate(record, this.refreshTtlMs, meta);
    const accessToken = this.signAccessToken({
      sub: principal.auth.id,
      actor: principal.auth.actorType,
      orgId: principal.auth.organizationId,
      ver: principal.auth.tokenVersion,
    });

    return {
      accessToken,
      refreshToken: next.token,
      refreshExpiresAt: next.expiresAt,
      csrfToken: randomBytes(24).toString('base64url'),
      accessMaxAgeMs: this.accessTtlMs,
      principal: {
        id: principal.auth.id,
        actorType: principal.auth.actorType,
        organizationId: principal.auth.organizationId,
        fullName: principal.profile.fullName,
        phone: principal.profile.phone,
        mustChangePassword: principal.profile.mustChangePassword,
      },
    };
  }

  async loadPrincipal(
    actorType: ActorType,
    actorId: string,
  ): Promise<{
    auth: {
      id: string;
      actorType: ActorType;
      organizationId: string | null;
      tokenVersion: number;
      role: UserRole | null;
      orgType: OrgType | null;
      adminRole: AdminRole | null;
      grants: Grants;
      isDirector: boolean;
    };
    profile: {
      fullName: string;
      phone: string;
      mustChangePassword: boolean;
      avatarImageId: string | null;
      language: Language | null;
      theme: Theme | null;
    };
  } | null> {
    if (actorType === 'user') {
      // The organization comes along so the access guard knows the school type
      // without a second query.
      const user = await this.adminDataSource
        .getRepository(User)
        .findOne({ where: { id: actorId }, relations: { organization: true, assignedRole: true } });
      if (!user || user.status === 'disabled') return null;
      return {
        auth: {
          id: user.id,
          actorType: 'user',
          organizationId: user.organizationId,
          tokenVersion: user.tokenVersion,
          role: user.role,
          orgType: user.organization?.type ?? null,
          adminRole: null,
          // No role and not the director means nothing at all, rather than
          // everything: an account that slipped through without a role must
          // not inherit the run of the place.
          grants: user.isDirector
            ? { all: true, permissions: [] }
            : { all: false, permissions: user.assignedRole?.permissions ?? [] },
          isDirector: user.isDirector,
        },
        profile: {
          fullName: user.fullName,
          phone: user.phone,
          mustChangePassword: user.mustChangePassword,
          avatarImageId: user.avatarImageId,
          language: user.language,
          theme: user.theme,
        },
      };
    }

    const admin = await this.adminDataSource.getRepository(Admin).findOne({ where: { id: actorId } });
    if (!admin || admin.status === 'disabled') return null;
    const adminRole =
      admin.role !== 'owner' && admin.adminRoleId
        ? await this.adminDataSource.getRepository(AdminRoleEntity).findOne({ where: { id: admin.adminRoleId } })
        : null;
    return {
      auth: {
        id: admin.id,
        actorType: 'admin',
        organizationId: null,
        tokenVersion: admin.tokenVersion,
        role: null,
        orgType: null,
        adminRole: admin.role,
        grants:
          admin.role === 'owner'
            ? { all: true, permissions: [] }
            : { all: false, permissions: adminRole?.permissions ?? [] },
        isDirector: false,
      },
      profile: {
        fullName: admin.fullName,
        phone: admin.phone,
        mustChangePassword: false,
        avatarImageId: admin.avatarImageId,
        language: admin.language,
        theme: admin.theme,
      },
    };
  }

  async logout(token: string | undefined): Promise<void> {
    if (token) await this.refreshTokens.revokeToken(token);
  }

  /**
   * Sign out everywhere. Revoking the refresh families alone left every other
   * device's access token working for up to 15 minutes; bumping tokenVersion
   * ends them now, as a password change does.
   */
  async logoutAll(actorType: ActorType, actorId: string): Promise<number> {
    const repo = this.adminDataSource.getRepository(actorType === 'user' ? User : Admin);
    await repo.increment({ id: actorId }, 'tokenVersion', 1);
    return this.refreshTokens.revokeAllForActor(actorType, actorId);
  }

  /**
   * Change a password. Requires the current one — the pre-rewrite screen did
   * not, so anyone with a briefly unattended session could set a new password
   * and take the account over permanently.
   */
  async changePassword(
    actorType: ActorType,
    actorId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    const repo = this.adminDataSource.getRepository(actorType === 'user' ? User : Admin);
    const record = await repo
      .createQueryBuilder('p')
      .addSelect('p.passwordHash')
      .where('p.id = :id', { id: actorId })
      .getOne();
    if (!record) throw new UnauthorizedException(msg('generic.unauthenticated'));

    const ok = await this.passwords.verify(record.passwordHash, currentPassword);
    if (!ok) throw new UnauthorizedException(msg('auth.wrongCurrentPassword'));
    assertSafePassword(newPassword, record.phone);

    const passwordHash = await this.passwords.hash(newPassword);
    // Bumping tokenVersion invalidates every access token already out there,
    // and revoking the refresh families ends other sessions — a password change
    // must not leave an attacker's session alive.
    await repo.update(actorId, {
      passwordHash,
      tokenVersion: record.tokenVersion + 1,
      ...(actorType === 'user' ? { mustChangePassword: false } : {}),
    });
    await this.refreshTokens.revokeAllForActor(actorType, actorId);
  }

  /** True when no platform admin exists yet, so the setup screen may show. */
  async needsSetup(): Promise<boolean> {
    const count = await this.adminDataSource.getRepository(Admin).count();
    return count === 0;
  }
}
