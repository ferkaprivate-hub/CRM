import { useCallback } from 'react';
import { can, type Grants, type OrgPermission, type PlatformPermission } from '@edu/contracts';
import { useAuth } from '@/lib/auth';

/**
 * What the signed-in account may do, as a function: `can('students.create')`.
 * Several arguments mean any one of them.
 *
 * This only decides what is *shown*. The server checks every request against
 * the same role, so a button hidden here is a convenience, not the guard.
 */
export function useCan() {
  const { user } = useAuth();
  const grants = user?.grants;
  return useCallback(
    (...wanted: (OrgPermission | PlatformPermission)[]) => can(grants, ...wanted),
    [grants],
  );
}

/** Each organization page and the permission that opens it, in sidebar order. */
const PAGES: { path: string; perm: OrgPermission; school?: boolean; centre?: boolean; teacherAccount?: boolean }[] = [
  { path: '/school/home', perm: 'myLessons.view', school: true, teacherAccount: true },
  { path: '/my-lessons', perm: 'myLessons.view', teacherAccount: true },
  { path: '/dashboard', perm: 'dashboard.view' },
  { path: '/tasks', perm: 'tasks.view' },
  { path: '/students', perm: 'students.view' },
  { path: '/teachers', perm: 'teachers.view' },
  { path: '/staff', perm: 'staff.view' },
  { path: '/groups', perm: 'groups.view' },
  { path: '/contracts', perm: 'contracts.view' },
  { path: '/cameras', perm: 'cameras.view' },
  { path: '/finance/payments', perm: 'payments.view' },
  { path: '/finance/debtors', perm: 'debtors.view' },
  { path: '/finance/expenses', perm: 'expenses.view' },
  { path: '/finance/salaries', perm: 'salaries.view', centre: true },
  { path: '/school/curriculum', perm: 'curriculum.view', school: true },
  { path: '/school/classes', perm: 'classes.view', school: true },
  { path: '/school/schedule', perm: 'schedule.view', school: true },
  { path: '/school/journal', perm: 'journal.view', school: true },
  { path: '/school/grades', perm: 'grades.view', school: true },
  { path: '/school/monitoring', perm: 'monitoring.view', school: true },
  { path: '/settings', perm: 'settings.view' },
];

/**
 * Where someone lands when the page they asked for is not theirs: the first
 * page their role opens. `/no-access` when it opens none at all.
 */
export function firstAllowedPath(grants: Grants | undefined, opts: { isSchool: boolean; isTeacherAccount: boolean }): string {
  for (const page of PAGES) {
    if (page.school && !opts.isSchool) continue;
    if (page.centre && opts.isSchool) continue;
    if (page.teacherAccount && !opts.isTeacherAccount) continue;
    if (can(grants, page.perm)) return page.path;
  }
  return '/no-access';
}
