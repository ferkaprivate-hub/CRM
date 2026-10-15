import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import type { Language, UserRole, UserStatus, Theme } from '@edu/contracts';
import { TimestampedOrgOwnedEntity } from './base.entity';
import { Office } from './office.entity';
import { Role } from './role.entity';

/**
 * An organization-side account: what used to be an `auth.users` row plus its
 * `profiles` row, merged into one table that owns its own credentials.
 *
 * Platform admins are deliberately NOT in here — see `Admin`. Keeping them
 * apart means an org token can never satisfy an admin route by accident, and
 * it removes the "profile with no login" state the old Staff screen created.
 */
@Entity('users')
export class User extends TimestampedOrgOwnedEntity {
  /**
   * Normalized E.164 phone — THE username. Globally unique rather than
   * per-org, because a person identifies themselves before we know which
   * organization they belong to.
   */
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 20 })
  phone: string;

  /** Optional contact address only. Never used to log in. */
  @Column({ type: 'varchar', length: 255, nullable: true })
  email: string | null;

  /** argon2id. `select: false` keeps it out of every ordinary find(). */
  @Column({ type: 'text', select: false })
  passwordHash: string;

  @Column({ type: 'varchar', length: 200 })
  fullName: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  position: string | null;

  /**
   * Whether this is a teacher account — which is what limits a teacher to their
   * own classes inside the school screens. What anyone may *open* is decided by
   * `roleId`, not this.
   */
  @Column({ type: 'varchar', length: 20, default: 'member' })
  role: UserRole;

  /**
   * The organization's one unrestricted account: the person whose registration
   * was approved. Holds no role, needs none, and alone manages roles.
   */
  @Column({ type: 'boolean', default: false })
  isDirector: boolean;

  /** Everyone but the director holds exactly one role. */
  @Column({ type: 'uuid', nullable: true })
  roleId: string | null;

  @ManyToOne(() => Role, { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({ name: 'role_id' })
  assignedRole: Role | null;

  @Column({ type: 'uuid', nullable: true })
  officeId: string | null;

  @ManyToOne(() => Office, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'office_id' })
  office: Office | null;

  /** Cloudflare Images id, not a URL — the variant is chosen at render time. */
  @Column({ type: 'varchar', length: 64, nullable: true })
  avatarImageId: string | null;

  @Column({ type: 'varchar', length: 20, default: 'active' })
  status: UserStatus;

  @Column({ type: 'boolean', default: false })
  mustChangePassword: boolean;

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
   * Bumping this invalidates every already-issued access token for this user.
   * Access tokens are self-contained and live 15 minutes, so this counter is
   * the only way to revoke one early — suspension, password reset, or an
   * explicit "log out everywhere".
   */
  @Column({ type: 'integer', default: 0 })
  tokenVersion: number;

  @Column({ type: 'timestamptz', nullable: true })
  lastLoginAt: Date | null;
}
