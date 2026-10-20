import type { Language, OrgType } from './enums';
import type { Timestamp } from './common';

/**
 * The platform's own sales CRM: people who answered an advert and want to know
 * about the product, followed up by whoever the owner hands them to.
 *
 * Nothing here belongs to a customer organization. A lead is a prospect, and
 * prospects have no tenant yet — which is why none of it is tenant-scoped.
 */

/** `owner` runs the platform; `crm_member` sees only the leads handed to them. */
export const ADMIN_ROLES = ['owner', 'crm_member'] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

/** Colours a status may wear. A closed list keeps the palette legible. */
export const LEAD_STATUS_COLORS = ['slate', 'sky', 'amber', 'violet', 'emerald', 'rose'] as const;
export type LeadStatusColor = (typeof LEAD_STATUS_COLORS)[number];

/** Where an advert runs. Only a label: it decides nothing. */
export const LEAD_SOURCES = ['instagram', 'facebook', 'telegram', 'other'] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

export interface LeadStatusDto {
  id: string;
  name: string;
  color: LeadStatusColor;
  position: number;
  /** New leads start here. Exactly one status is the default. */
  isDefault: boolean;
  leadCount: number;
}

export interface LeadStatusInput {
  name: string;
  color: LeadStatusColor;
  isDefault?: boolean;
}

export interface LeadCampaignDto {
  id: string;
  name: string;
  source: LeadSource;
  /** The `c=` value in the advert link. Not a secret; it only labels the lead. */
  code: string;
  leadCount: number;
  createdAt: Timestamp;
}

export interface LeadCampaignInput {
  name: string;
  source: LeadSource;
}

export interface LeadDto {
  id: string;
  orgType: OrgType;
  name: string;
  position: string;
  phone: string;
  message: string;
  statusId: string;
  statusName: string;
  statusColor: LeadStatusColor;
  assigneeId: string | null;
  assigneeName: string | null;
  campaignId: string | null;
  campaignName: string | null;
  /** The organization the owner created from this lead; null until then. */
  organizationId: string | null;
  organizationName: string | null;
  commentCount: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface LeadCommentDto {
  id: string;
  leadId: string;
  authorId: string | null;
  authorName: string;
  body: string;
  createdAt: Timestamp;
}

export interface LeadDetailDto extends LeadDto {
  comments: LeadCommentDto[];
}

/** What the public advert form sends. */
export interface PublicLeadInput {
  orgType: OrgType;
  name: string;
  position: string;
  phone: string;
  message: string;
  /** The campaign code from the link, if there was one. */
  campaign?: string;
}

/**
 * The platform owner turns a lead into a customer: everything a registration
 * would have asked, prefilled from the lead and editable.
 */
export interface CreateOrganizationFromLeadInput {
  orgName: string;
  orgType: OrgType;
  fullName: string;
  position: string;
  phone: string;
  /** The director's starting language, and the SMS's. */
  language: Language;
}

export interface CreateOrganizationFromLeadResult {
  lead: LeadDetailDto;
  organizationId: string;
  organizationName: string;
  /** The director's sign-in phone and one-time password — shown once. */
  login: string;
  tempPassword: string;
  sms: { status: string; error?: string };
}

export interface UpdateLeadInput {
  statusId?: string;
  /** `null` takes the lead back off whoever had it. Owner only. */
  assigneeId?: string | null;
}

/** A person who can sign in to the platform dashboard. */
export interface AdminMemberDto {
  id: string;
  fullName: string;
  phone: string;
  role: AdminRole;
  /** A team member's role; null for the owner. */
  roleId: string | null;
  roleName: string | null;
  status: 'active' | 'disabled';
  lastLoginAt: Timestamp | null;
  createdAt: Timestamp;
}

export interface CreateAdminMemberInput {
  fullName: string;
  phone: string;
  roleId: string;
}
