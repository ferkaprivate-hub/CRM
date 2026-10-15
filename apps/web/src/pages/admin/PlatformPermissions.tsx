import { PLATFORM_PERMISSION_CATALOG } from '@edu/contracts';
import { platformRolesApi } from '@/api/resources';
import { RoleEditor } from '@/components/RoleEditor';
import { usePlatformRoles, useRefresh } from '@/queries/hooks';
import { ROLE_KEYS } from '@/queries/keys';
import { useI18n } from '@/i18n';

/**
 * Roles for the platform team — the owner's alone. Who holds which role is
 * set on the Team tab, next to the person.
 */
export function PlatformPermissions() {
  const { t } = useI18n();
  const refresh = useRefresh(ROLE_KEYS);
  const { data: roles, isLoading } = usePlatformRoles();

  return (
    <div>
      <div className="mb-5">
        <h2 className="text-xl font-bold text-slate-900">{t.permissions.title}</h2>
        <p className="text-sm text-slate-500">{t.permissions.platformSubtitle}</p>
      </div>
      <RoleEditor
        catalog={PLATFORM_PERMISSION_CATALOG}
        roles={roles}
        loading={isLoading}
        onCreate={platformRolesApi.create}
        onUpdate={platformRolesApi.update}
        onRemove={platformRolesApi.remove}
        onChanged={refresh}
      />
    </div>
  );
}
