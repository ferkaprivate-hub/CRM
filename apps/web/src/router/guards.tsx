import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { can, type OrgPermission } from '@edu/contracts';
import { useAuth } from '@/lib/auth';
import { firstAllowedPath } from '@/lib/permissions';

/** Route guard: renders the page, or sends the person to the first one they may open. */
export function RequirePermission({ any, children }: { any: OrgPermission[]; children: ReactNode }) {
  const { user, organization } = useAuth();
  if (can(user?.grants, ...any)) return <>{children}</>;
  const to = firstAllowedPath(user?.grants, {
    isSchool: organization?.type === 'private_school',
    isTeacherAccount: user?.role === 'teacher',
  });
  return <Navigate to={to} replace />;
}

/** Route guard for the director-only Permissions screen. */
export function RequireDirector({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (user?.isDirector) return <>{children}</>;
  return <Navigate to="/dashboard" replace />;
}
