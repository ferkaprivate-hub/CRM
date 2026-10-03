import { ALL_ORG_PERMISSIONS, SCHOOL_MENUS, type OrgType } from '@edu/contracts';

/**
 * The roles a new organization starts with, matching what the Roles migration
 * gave every existing one. They are ordinary rows the director can rename,
 * change or delete; `code` only lets the interface translate the name until
 * the director renames it.
 */

const TASK_BOSS = ['tasks.create', 'tasks.update', 'tasks.delete', 'tasks.viewAll'];

const TEACHER = [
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
    return isSchool || !(SCHOOL_MENUS as readonly string[]).includes(menu);
  });
  const roles = [
    { name: 'Full access', code: 'full_access', permissions: full },
    { name: 'Staff member', code: 'staff', permissions: full.filter((p) => !TASK_BOSS.includes(p)) },
  ];
  if (isSchool) roles.push({ name: 'Teacher', code: 'teacher', permissions: TEACHER });
  return roles;
}
