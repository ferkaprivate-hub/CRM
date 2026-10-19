import type { AdminRole, Grants, Language, Theme, UserRole } from '@edu/contracts';
import { http } from './http';

export interface Me {
  id: string;
  actorType: 'user' | 'admin';
  organizationId: string | null;
  fullName: string;
  phone: string;
  mustChangePassword: boolean;
  /** `teacher` accounts reach only the school pages meant for them. */
  role: UserRole | null;
  /** Platform admins only: `crm_member` reaches the sales CRM and nothing else. */
  adminRole: AdminRole | null;
  /** What this account may do. `all` for a director or the platform owner. */
  grants: Grants;
  /** The organization's one unrestricted account, who manages roles. */
  isDirector: boolean;
  avatarUrl: string | null;
  /** `null` until the person picks one; the browser's language applies until then. */
  language: Language | null;
  /** `null` until the person picks one; light is shown until then. */
  theme: Theme | null;
  /** Null for a platform admin, who belongs to no organization. */
  organization: OrganizationSummary | null;
}

export interface OrganizationSummary {
  id: string;
  name: string;
  type: 'course_center' | 'private_school';
  phone: string | null;
  status: 'active' | 'suspended';
  /** Null until the platform uploads the organization's own logo; EduWay's is shown until then. */
  logoUpdatedAt: string | null;
}

export const authApi = {
  /**
   * One request where the old client made two in parallel — the profile joined
   * to its organization, plus a separate platform-admin lookup.
   */
  me: () => http.get<Me>('/auth/me'),

  login: (phone: string, password: string) =>
    http.post<{ user: Me; csrfToken: string }>('/auth/login', { phone, password }),

  updateMe: (body: { fullName?: string; avatarUrl?: string | null; language?: Language; theme?: Theme }) =>
    http.patch<Me>('/auth/me', body),

  logout: () => http.post<void>('/auth/logout'),
  logoutAll: () => http.post<void>('/auth/logout-all'),

  changePassword: (currentPassword: string, newPassword: string) =>
    http.post<void>('/auth/me/password', { currentPassword, newPassword }),

  setup: (body: {
    phone: string;
    fullName: string;
    email?: string;
    password: string;
    setupToken?: string;
  }) => http.post<{ user: Me; csrfToken: string }>('/auth/setup', body),
};
