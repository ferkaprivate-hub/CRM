import { Column, Entity, Index } from 'typeorm';
import type { Language, OrgType, RegistrationStatus } from '@edu/contracts';
import { BaseEntity } from './base.entity';

/**
 * A public request to join the platform, reviewed by a platform admin.
 *
 * Not tenant-owned: the row exists before any organization does, and
 * `organizationId` is filled in only once the request is approved.
 *
 * Two columns from the old schema are gone on purpose:
 *
 * - `temp_password` — the generated password used to be written here in
 *   plaintext and left there forever. It now exists only in the HTTP response
 *   body of the approval call, which is where the UI already reads it from to
 *   show its one-time "copy" box.
 * - `email` — accounts are identified by phone, so there was nothing to store.
 */
@Entity('registration_requests')
export class RegistrationRequest extends BaseEntity {
  @Column({ type: 'varchar', length: 30 })
  orgType: OrgType;

  @Column({ type: 'varchar', length: 200 })
  fullName: string;

  /** Normalized E.164. Becomes the created user's login on approval. */
  @Column({ type: 'varchar', length: 20 })
  phone: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  position: string | null;

  @Column({ type: 'varchar', length: 200 })
  orgName: string;

  @Index()
  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status: RegistrationStatus;

  @Column({ type: 'uuid', nullable: true })
  organizationId: string | null;

  @Column({ type: 'uuid', nullable: true })
  createdUserId: string | null;

  @Column({ type: 'uuid', nullable: true })
  reviewedByAdminId: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  reviewedAt: Date | null;

  @Column({ type: 'text', nullable: true })
  rejectionReason: string | null;

  /**
   * The language the form was filled in. The approval SMS goes out in it, and
   * the account it creates starts in it.
   */
  @Column({ type: 'varchar', length: 2, nullable: true })
  language: Language | null;

  /** Outcome of the post-commit welcome SMS. Never blocks the approval. */
  @Column({ type: 'varchar', length: 20, nullable: true })
  smsStatus: string | null;

  @Column({ type: 'text', nullable: true })
  smsError: string | null;
}
