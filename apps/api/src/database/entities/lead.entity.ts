import { Column, Entity, Index, JoinColumn, ManyToOne, OneToMany } from 'typeorm';
import type { LeadSource, LeadStatusColor, OrgType } from '@edu/contracts';
import { BaseEntity, TimestampedEntity } from './base.entity';
import type { Admin } from './admin.entity';
import type { Organization } from './organization.entity';

/**
 * The platform's sales pipeline. None of these four entities is tenant-owned:
 * a lead is a prospect with no organization, so they extend the plain base
 * classes and are reachable only through the platform-admin connection.
 */

@Entity('lead_statuses')
export class LeadStatus extends TimestampedEntity {
  @Column({ type: 'varchar', length: 60 })
  name: string;

  @Column({ type: 'varchar', length: 20, default: 'slate' })
  color: LeadStatusColor;

  @Column({ type: 'integer', default: 0 })
  position: number;

  @Column({ type: 'boolean', default: false })
  isDefault: boolean;
}

@Entity('lead_campaigns')
export class LeadCampaign extends TimestampedEntity {
  @Column({ type: 'varchar', length: 120 })
  name: string;

  @Column({ type: 'varchar', length: 20, default: 'instagram' })
  source: LeadSource;

  @Column({ type: 'varchar', length: 24, unique: true })
  code: string;
}

@Entity('leads')
export class Lead extends TimestampedEntity {
  @Column({ type: 'varchar', length: 20 })
  orgType: OrgType;

  @Column({ type: 'varchar', length: 200 })
  name: string;

  @Column({ type: 'varchar', length: 200 })
  position: string;

  @Column({ type: 'varchar', length: 20 })
  phone: string;

  @Column({ type: 'text' })
  message: string;

  @Index()
  @Column({ type: 'uuid' })
  statusId: string;

  @ManyToOne(() => LeadStatus, { onDelete: 'RESTRICT', nullable: false })
  @JoinColumn({ name: 'status_id' })
  status: LeadStatus;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  assigneeId: string | null;

  @ManyToOne('Admin', { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'assignee_id' })
  assignee: Admin | null;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  campaignId: string | null;

  @ManyToOne(() => LeadCampaign, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'campaign_id' })
  campaign: LeadCampaign | null;

  /** The organization the owner created from this lead; null until then. */
  @Column({ type: 'uuid', nullable: true })
  organizationId: string | null;

  @ManyToOne('Organization', { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'organization_id' })
  organization: Organization | null;

  @OneToMany(() => LeadComment, (c) => c.lead)
  comments: LeadComment[];
}

@Entity('lead_comments')
export class LeadComment extends BaseEntity {
  @Index()
  @Column({ type: 'uuid' })
  leadId: string;

  @ManyToOne(() => Lead, (l) => l.comments, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'lead_id' })
  lead: Lead;

  @Column({ type: 'uuid', nullable: true })
  authorId: string | null;

  /** Copied, so a comment keeps its author's name after they leave. */
  @Column({ type: 'varchar', length: 200 })
  authorName: string;

  @Column({ type: 'text' })
  body: string;
}
