/**
 * Roles and permissions.
 *
 * A permission is `<menu>.<action>`. Every menu has `view`, which is what makes
 * the menu appear and its content readable; the other actions are what a
 * person may *do* there. Holding an action without its menu's `view` means
 * nothing — the interface does not let a role be saved that way, and the
 * server would refuse the screen anyway.
 *
 * Two catalogs, because there are two kinds of account: organization users
 * (`users`) and platform admins (`admins`). Each has exactly one unrestricted
 * account — an organization's **director**, the platform's **owner** — who
 * alone manages roles. Everyone else holds exactly one role.
 *
 * The catalogs are the single source of truth for both sides: the API checks
 * against these strings and the role editor is drawn from them, so a new
 * action is one entry here plus the decorator on its route.
 */

/** Organization menus, in the order the role editor lists them. */
export const ORG_PERMISSION_CATALOG = {
  dashboard: [],
  tasks: ['create', 'update', 'delete', 'viewAll'],
  students: ['create', 'update', 'delete', 'tabel', 'contracts'],
  contracts: ['create', 'update', 'delete'],
  teachers: ['create', 'update', 'delete', 'accounts'],
  staff: ['create', 'update', 'delete'],
  groups: ['create', 'update', 'delete', 'enroll', 'schedules', 'attendance', 'resume'],
  cameras: ['manage'],
  payments: ['create', 'update', 'delete'],
  debtors: [],
  expenses: ['create', 'update', 'delete'],
  salaries: ['pay', 'tariffs'],
  myLessons: ['attendance'],
  curriculum: ['create', 'update', 'delete'],
  classes: ['create', 'update', 'delete', 'members'],
  schedule: ['create', 'update', 'delete'],
  journal: ['update'],
  grades: ['create', 'update', 'delete', 'finals'],
  monitoring: [],
  settings: ['update', 'billing'],
} as const;

/** Menus only a private school has. A course centre's role editor omits them. */
export const SCHOOL_MENUS = ['curriculum', 'classes', 'schedule', 'journal', 'grades', 'monitoring'] as const;

/**
 * Menus only a course centre has. A private school's role editor omits them, as
 * a centre's omits `SCHOOL_MENUS`. Teacher salaries: `salaries.view` opens the
 * Salaries page and the tariffs, `salaries.pay` records and cancels payouts,
 * `salaries.tariffs` manages tariffs and puts teachers on them.
 */
export const CENTRE_MENUS = ['salaries'] as const;

/** True when a permission exists only at a course centre (a centre menu or a centre-only action). */
export function isCentreOnlyPermission(permission: string): boolean {
  return (
    (CENTRE_MENUS as readonly string[]).includes(permission.split('.')[0]) ||
    (CENTRE_ONLY_PERMISSIONS as readonly string[]).includes(permission)
  );
}

/**
 * Actions only a course centre has. A private school plans lessons on its
 * timetable and takes attendance in the journal, and always bills a whole
 * month, so its role editor omits these. `settings.billing` switches the
 * centre between Oylik and Kunlik, and the stopping of students who have not
 * paid; `groups.resume` lets a stopped student continue or gives extra time.
 */
export const CENTRE_ONLY_PERMISSIONS = [
  'groups.schedules',
  'groups.attendance',
  'groups.resume',
  'myLessons.attendance',
  'settings.billing',
] as const;

/** Platform menus — the admin dashboard's tabs. */
export const PLATFORM_PERMISSION_CATALOG = {
  overview: [],
  requests: ['approve'],
  organizations: ['update'],
  analytics: [],
  // Bot settings are the owner's alone, on the Telegram tab.
  liveChat: [],
  crm: ['viewAll', 'update', 'comment', 'assign', 'delete', 'statuses', 'campaigns'],
  team: ['create', 'update'],
} as const;

type Catalog = Record<string, readonly string[]>;
type PermissionsOf<C extends Catalog> = {
  [M in keyof C & string]: `${M}.view` | `${M}.${C[M][number]}`;
}[keyof C & string];

export type OrgMenu = keyof typeof ORG_PERMISSION_CATALOG;
export type OrgPermission = PermissionsOf<typeof ORG_PERMISSION_CATALOG>;
export type PlatformMenu = keyof typeof PLATFORM_PERMISSION_CATALOG;
export type PlatformPermission = PermissionsOf<typeof PLATFORM_PERMISSION_CATALOG>;

function flatten(catalog: Catalog): string[] {
  return Object.entries(catalog).flatMap(([menu, actions]) => [`${menu}.view`, ...actions.map((a) => `${menu}.${a}`)]);
}

export const ALL_ORG_PERMISSIONS = flatten(ORG_PERMISSION_CATALOG) as OrgPermission[];
export const ALL_PLATFORM_PERMISSIONS = flatten(PLATFORM_PERMISSION_CATALOG) as PlatformPermission[];

/**
 * Drop anything unknown, and any action whose menu is not viewable. Both sides
 * run this: the editor so it cannot show a contradiction, the API so a
 * hand-made request cannot store one.
 */
export function normalizePermissions(list: readonly string[], known: readonly string[]): string[] {
  const set = new Set(list.filter((p) => known.includes(p)));
  return [...set].filter((p) => p.endsWith('.view') || set.has(`${p.split('.')[0]}.view`)).sort();
}

/**
 * What a signed-in account may do. `all` is the director or owner; otherwise
 * the role's list. A plain object rather than a Set so it crosses the wire.
 */
export interface Grants {
  all: boolean;
  permissions: string[];
}

/** True when the grants include any one of `wanted`. */
export function can(grants: Grants | null | undefined, ...wanted: string[]): boolean {
  if (!grants) return false;
  if (grants.all) return true;
  return wanted.some((p) => grants.permissions.includes(p));
}

export interface RoleDto {
  id: string;
  name: string;
  permissions: string[];
  /** `full_access` / `teacher` for the ones created on upgrade; null for the director's own. */
  code: string | null;
  memberCount: number;
  createdAt: string;
}

export interface RoleInput {
  name: string;
  permissions: string[];
}

/** One person on the roles screen, with the role they hold. */
export interface RoleMemberDto {
  id: string;
  fullName: string;
  phone: string;
  kind: 'staff' | 'teacher' | 'director' | 'owner' | 'member';
  roleId: string | null;
  roleName: string | null;
  status: string;
}
