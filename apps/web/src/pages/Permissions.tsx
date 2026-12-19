import { useMemo, useState } from 'react';
import { CENTRE_MENUS, ORG_PERMISSION_CATALOG, SCHOOL_MENUS, isCentreOnlyPermission } from '@edu/contracts';
import { rolesApi } from '@/api/resources';
import { ApiError } from '@/api/http';
import { RoleEditor } from '@/components/RoleEditor';
import { useRoleName } from '@/lib/roleName';
import { PageHeader, Select, Spinner } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useRefresh, useRolePeople, useRoles } from '@/queries/hooks';
import { ROLE_KEYS } from '@/queries/keys';
import { useI18n } from '@/i18n';
import { notify } from '@/lib/feedback';

type Tab = 'roles' | 'people';

/**
 * The director's Permissions screen: roles, and who holds which.
 *
 * Only the director reaches it (the route and every API call check). A course
 * centre's editor leaves out the school menus, and a school's leaves out the
 * centre's own (salaries, group schedules and attendance), which would only be noise.
 */
export function Permissions() {
  const { t } = useI18n();
  const { organization } = useAuth();
  const refresh = useRefresh(ROLE_KEYS);
  const [tab, setTab] = useState<Tab>('roles');
  const { data: roles, isLoading } = useRoles();

  const catalog = useMemo(() => {
    const isSchool = organization?.type === 'private_school';
    const notHere: readonly string[] = isSchool ? CENTRE_MENUS : SCHOOL_MENUS;
    return Object.fromEntries(
      Object.entries(ORG_PERMISSION_CATALOG)
        .filter(([menu]) => !notHere.includes(menu))
        .map(([menu, actions]) => [
          menu,
          isSchool ? actions.filter((action) => !isCentreOnlyPermission(`${menu}.${action}`)) : actions,
        ]),
    );
  }, [organization?.type]);

  return (
    <div>
      <PageHeader title={t.permissions.title} subtitle={t.permissions.subtitle} />

      <div className="mb-5 flex gap-1 rounded-lg border border-slate-200 bg-white p-1 sm:w-fit">
        {(['roles', 'people'] as const).map((key) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
              tab === key ? 'bg-sky-50 text-sky-700' : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            {key === 'roles' ? t.permissions.rolesTab : t.permissions.peopleTab}
          </button>
        ))}
      </div>

      {tab === 'roles' ? (
        <RoleEditor
          catalog={catalog}
          roles={roles}
          loading={isLoading}
          onCreate={rolesApi.create}
          onUpdate={rolesApi.update}
          onRemove={rolesApi.remove}
          onChanged={refresh}
        />
      ) : (
        <People />
      )}
    </div>
  );
}

/** Everyone who signs in, and the role each holds. The director holds none. */
function People() {
  const { t } = useI18n();
  const roleName = useRoleName();
  const refresh = useRefresh(ROLE_KEYS);
  const { data: people, isLoading } = useRolePeople();
  const { data: roles } = useRoles();
  const [saving, setSaving] = useState<string | null>(null);

  const assign = async (userId: string, roleId: string) => {
    setSaving(userId);
    try {
      await rolesApi.assign(userId, roleId);
      await refresh();
    } catch (err) {
      notify.error(err instanceof ApiError ? err.message : t.permissions.failed);
    } finally {
      setSaving(null);
    }
  };

  if (isLoading) return <Spinner />;

  return (
    <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
      {(people ?? []).map((p) => (
        <div key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-slate-900">
              {p.fullName}{' '}
              <span className="ml-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-normal text-slate-600">{t.permissions.kinds[p.kind]}</span>
              {p.status === 'disabled' && <span className="ml-1 text-xs text-rose-600">· {t.status.disabled ?? 'disabled'}</span>}
            </p>
            <p className="text-xs text-slate-500">{p.phone}</p>
          </div>
          {p.kind === 'director' ? (
            <span className="text-sm text-slate-500">{t.permissions.director}</span>
          ) : (
            <div className="w-56">
              <Select value={p.roleId ?? ''} disabled={saving === p.id} onChange={(e) => e.target.value && assign(p.id, e.target.value)}>
                {!p.roleId && <option value="">{t.permissions.noRole}</option>}
                {(roles ?? []).map((r) => (
                  <option key={r.id} value={r.id}>{roleName(r)}</option>
                ))}
              </Select>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
