import { ALL_ORG_PERMISSIONS, isCentreOnlyPermission, SCHOOL_MENUS, type OrgType } from '@edu/contracts';

/**
 * The roles a new organization starts with, matching what the Roles migration
 * gave every existing one. They are ordinary rows the director can rename,
 * change or delete; `code` only lets the interface translate the name until
 * the director renames it.
 */

const TASK_BOSS = ['tasks.create', 'tasks.update', 'tasks.delete', 'tasks.viewAll'];

/**
 * Switching a centre between Oylik and Kunlik rewrites every student's recorded
 * months at once, so "Staff member" does not get it; "Full access" does. The
 * same goes for teacher salaries (the owner's decision of 2026-12-08) and for
 * letting a student stopped for an unpaid fee continue (2026-12-14).
 */
const STAFF_WITHOUT = [
  ...TASK_BOSS,
  'settings.billing',
  'salaries.view',
  'salaries.pay',
  'salaries.tariffs',
  'groups.resume',
];

/** A centre's teacher has one page: their lessons, and attendance on them. */
const CENTRE_TEACHER = ['myLessons.view', 'myLessons.attendance'];

const SCHOOL_TEACHER = [
  'myLessons.view',
  'journal.view', 'journal.update',
  'grades.view', 'grades.create', 'grades.update', 'grades.delete', 'grades.finals',
];

export function defaultRoles(type: OrgType): { name: string; code: string; permissions: string[] }[] {
  const isSchool = type === 'private_school';
  // "My lessons" is a teacher's own page; nobody else has lessons on it.
  const full: string[] = ALL_ORG_PERMISSIONS.filter((p) => {
    const menu = p.split('.')[0];
    if (menu === 'myLessons') return false;
    if (isSchool) return !isCentreOnlyPermission(p);
    return !(SCHOOL_MENUS as readonly string[]).includes(menu);
  });
  return [
    { name: 'Full access', code: 'full_access', permissions: full },
    { name: 'Staff member', code: 'staff', permissions: full.filter((p) => !STAFF_WITHOUT.includes(p)) },
    { name: 'Teacher', code: 'teacher', permissions: isSchool ? SCHOOL_TEACHER : CENTRE_TEACHER },
  ];
}
