import { useI18n } from '@/i18n';

/** English names the upgrade gave the built-in roles; shown translated until renamed. */
const BUILT_IN_EN: Record<string, string> = { full_access: 'Full access', staff: 'Staff member', teacher: 'Teacher' };

export function useRoleName() {
  const { t } = useI18n();
  return (role: { name: string; code: string | null } | null | undefined): string => {
    if (!role) return t.permissions.noRole;
    if (role.code && role.name === BUILT_IN_EN[role.code]) return t.permissions.builtIn[role.code] ?? role.name;
    return role.name;
  };
}
