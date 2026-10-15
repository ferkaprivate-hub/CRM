import { Column, Entity, Index } from 'typeorm';
import type { AdminRole, Language, UserStatus, Theme } from '@edu/contracts';
import { TimestampedEntity } from './base.entity';

/**
 * A platform administrator.
 *
 * Deliberately not an `OrgOwnedEntity`: an admin belongs to no organization,
 * and their JWT carries `orgId: null`. That is what stops an admin token from
 * implicitly satisfying an org-scoped route, where every tenant filter would
 * otherwise quietly degrade to `organization_id IS NULL`.
 */
@Entity('admins')
export class Admin extends TimestampedEntity {
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 20 })
  phone: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  email: string | null;

  @Column({ type: 'text', select: false })
  passwordHash: string;

  @Column({ type: 'varchar', length: 200 })
  fullName: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  avatarImageId: string | null;

  /**
   * Interface language, chosen from the switcher. `null` means never chosen —
   * the client then follows the browser rather than us guessing.
   */
  @Column({ type: 'varchar', length: 2, nullable: true })
  language: Language | null;

  /** Light or dark, chosen from the header switch. `null` = never chosen, shown light. */
  @Column({ type: 'varchar', length: 10, nullable: true })
  theme: Theme | null;

  /**
   * `owner` runs the platform. `crm_member` signs in to the same dashboard
   * but reaches only the sales CRM, and only the leads handed to them.
   */
  @Column({ type: 'varchar', length: 20, default: 'owner' })
  role: AdminRole;

  /** A team member's role. The owner holds none and needs none. */
  @Column({ type: 'uuid', nullable: true })
  adminRoleId: string | null;

  @Column({ type: 'varchar', length: 20, default: 'active' })
  status: UserStatus;

  @Column({ type: 'integer', default: 0 })
  tokenVersion: number;

  @Column({ type: 'timestamptz', nullable: true })
  lastLoginAt: Date | null;
}
