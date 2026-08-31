import { Column, Entity, Index } from 'typeorm';
import type { ActorType } from '@edu/contracts';
import { BaseEntity } from './base.entity';

/**
 * One issued refresh token. Rotation is persisted so sessions stay revocable.
 *
 * Hashing is SHA-256, not argon2 — deliberately. The token is already 256 bits
 * of server-generated entropy, so it needs no key stretching, and every refresh
 * has to find the row *by hash* in O(1). An argon2 hash cannot be looked up.
 *
 * Reuse detection: presenting a token whose `replacedById` is already set means
 * the token was replayed, so the whole `familyId` is revoked. A short grace
 * window (see AuthService) keeps parallel requests from tripping this — the
 * detail screens fire seven requests at once and they all refresh together.
 */
@Entity('refresh_tokens')
@Index(['actorType', 'actorId'])
@Index(['familyId'])
export class RefreshToken extends BaseEntity {
  @Column({ type: 'varchar', length: 10 })
  actorType: ActorType;

  @Column({ type: 'uuid' })
  actorId: string;

  /** Hex SHA-256 of the opaque token. The token itself is never stored. */
  @Index({ unique: true })
  @Column({ type: 'char', length: 64 })
  tokenHash: string;

  /** Shared by every token descended from one login. Revoked as a unit. */
  @Column({ type: 'uuid' })
  familyId: string;

  /** Set when this token has been rotated; presenting it again is a replay. */
  @Column({ type: 'uuid', nullable: true })
  replacedById: string | null;

  @Column({ type: 'timestamptz' })
  expiresAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  revokedAt: Date | null;

  @Column({ type: 'varchar', length: 400, nullable: true })
  userAgent: string | null;

  @Column({ type: 'inet', nullable: true })
  ip: string | null;
}
