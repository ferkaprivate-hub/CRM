import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, IsNull, LessThan } from 'typeorm';
import type { ActorType } from '@edu/contracts';
import { RefreshToken } from '../../database/entities';

/**
 * How long a just-rotated token keeps working.
 *
 * Without this, refresh is a correctness bug waiting for a slow network. The
 * student detail screen fires seven requests at once; when the access token
 * expires they all 401 together, all refresh with the same token, and every
 * one after the first looks exactly like a stolen-token replay — so the family
 * gets revoked and the user is thrown out mid-session.
 *
 * A short window lets the genuine stampede through while a replay minutes or
 * hours later, which is what theft actually looks like, still trips detection.
 * The client's single-flight refresh is the other half; both are needed.
 */
const REUSE_GRACE_MS = 10_000;

export interface IssuedRefreshToken {
  token: string;
  expiresAt: Date;
  familyId: string;
}

export type RefreshValidation =
  | { outcome: 'valid'; record: RefreshToken }
  | { outcome: 'grace'; record: RefreshToken }
  | { outcome: 'reused'; record: RefreshToken }
  | { outcome: 'unknown' }
  | { outcome: 'expired' }
  | { outcome: 'revoked' };

@Injectable()
export class RefreshTokenService {
  private readonly logger = new Logger(RefreshTokenService.name);

  constructor(@InjectDataSource('admin') private readonly dataSource: DataSource) {}

  private get repo() {
    return this.dataSource.getRepository(RefreshToken);
  }

  /**
   * SHA-256, not argon2.
   *
   * The token is 256 bits of server-generated randomness, so there is no
   * low-entropy secret to stretch, and every refresh has to find the row *by
   * hash* in O(1) — an argon2 hash cannot be looked up, only compared.
   */
  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  async issue(params: {
    actorType: ActorType;
    actorId: string;
    ttlMs: number;
    familyId?: string;
    userAgent?: string | null;
    ip?: string | null;
  }): Promise<IssuedRefreshToken> {
    const token = randomBytes(32).toString('base64url');
    const familyId = params.familyId ?? randomUUID();
    const expiresAt = new Date(Date.now() + params.ttlMs);

    const record = this.repo.create({
      actorType: params.actorType,
      actorId: params.actorId,
      tokenHash: this.hashToken(token),
      familyId,
      expiresAt,
      userAgent: params.userAgent?.slice(0, 400) ?? null,
      ip: params.ip ?? null,
    });
    await this.repo.save(record);

    return { token, expiresAt, familyId };
  }

  /** Classify a presented token without mutating anything. */
  async validate(token: string): Promise<RefreshValidation> {
    const record = await this.repo.findOne({ where: { tokenHash: this.hashToken(token) } });
    if (!record) return { outcome: 'unknown' };

    // Revocation is checked FIRST and beats everything else. Testing
    // `replacedById` ahead of it would let a token from an already-revoked
    // family back in through the grace branch, which is precisely the window an
    // attacker holding a stolen token would be replaying in.
    if (record.revokedAt) return { outcome: 'revoked' };
    if (record.expiresAt.getTime() <= Date.now()) return { outcome: 'expired' };

    if (record.replacedById) {
      // Already rotated. Genuine parallel requests land here microseconds
      // later; a replay lands here much later. "Later" is counted from the
      // rotation, which is when the successor was made. It used to be counted
      // from this token's own creation, and a real token is always older than
      // the window (it is used once its 15-minute access token has expired),
      // so two tabs renewing together revoked the whole session.
      const successor = await this.repo.findOne({ where: { id: record.replacedById } });
      const sinceRotation = successor ? Date.now() - successor.createdAt.getTime() : Infinity;
      return sinceRotation <= REUSE_GRACE_MS
        ? { outcome: 'grace', record }
        : { outcome: 'reused', record };
    }

    return { outcome: 'valid', record };
  }

  /** Rotate: mint a successor in the same family and point the old row at it. */
  async rotate(
    current: RefreshToken,
    ttlMs: number,
    meta: { userAgent?: string | null; ip?: string | null } = {},
  ): Promise<IssuedRefreshToken> {
    const next = await this.issue({
      actorType: current.actorType,
      actorId: current.actorId,
      ttlMs,
      familyId: current.familyId,
      userAgent: meta.userAgent,
      ip: meta.ip,
    });

    const successor = await this.repo.findOne({
      where: { tokenHash: this.hashToken(next.token) },
    });
    await this.repo.update(current.id, { replacedById: successor?.id ?? null });

    return next;
  }

  /**
   * Revoke a whole family. Called when a token is replayed: the presented
   * token is either the attacker's or the victim's, and there is no way to tell
   * which, so every descendant of that login is killed and both parties have
   * to authenticate again.
   */
  async revokeFamily(familyId: string, reason: string): Promise<number> {
    // `revokedAt: IsNull()`, never `undefined`. TypeORM does not read an
    // undefined criterion as "is null" — it produces a comparison that matches
    // no rows, so this update silently revoked nothing while still returning
    // 401 for the replayed token. The endpoint looked correct; the protection
    // was absent.
    const result = await this.repo.update(
      { familyId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
    this.logger.warn(`Revoked refresh family ${familyId} (${reason}); ${result.affected ?? 0} token(s)`);
    return result.affected ?? 0;
  }

  /** Revoke every session for one principal ("log out everywhere"). */
  async revokeAllForActor(actorType: ActorType, actorId: string): Promise<number> {
    const result = await this.repo.update(
      { actorType, actorId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
    return result.affected ?? 0;
  }

  async revokeToken(token: string): Promise<void> {
    await this.repo.update({ tokenHash: this.hashToken(token) }, { revokedAt: new Date() });
  }

  /** Housekeeping: drop rows that can no longer authenticate anything. */
  async purgeExpired(): Promise<number> {
    const result = await this.repo.delete({ expiresAt: LessThan(new Date()) });
    return result.affected ?? 0;
  }
}
