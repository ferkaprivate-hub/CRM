import { useEffect, useMemo, useState } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import { normalizePermissions, type RoleDto } from '@edu/contracts';
import { ApiError } from '@/api/http';
import { Button, Input, Spinner } from '@/components/ui';
import { useI18n } from '@/i18n';
import { useRoleName } from '@/lib/roleName';
import { ask } from '@/lib/feedback';

interface Props {
  /** Menus in display order, each with the actions it offers beyond `view`. */
  catalog: Record<string, readonly string[]>;
  roles: RoleDto[] | undefined;
  loading: boolean;
  onCreate: (body: { name: string; permissions: string[] }) => Promise<RoleDto>;
  onUpdate: (id: string, body: { name: string; permissions: string[] }) => Promise<unknown>;
  onRemove: (id: string) => Promise<unknown>;
  onChanged: () => void | Promise<void>;
}

/**
 * Roles on the left; the chosen role's two sections on the right.
 *
 * **Menus** are what a person can open — opening one lets them see what is in
 * it and nothing more. **Actions** are grouped under their menu and can only
 * be ticked once that menu is on; turning a menu off drops its actions, so the
 * editor can never hold "may delete students" for someone who cannot see them.
 * The server applies the same rule when it saves.
 */
export function RoleEditor({ catalog, roles, loading, onCreate, onUpdate, onRemove, onChanged }: Props) {
  const { t } = useI18n();
  const roleName = useRoleName();
  const known = useMemo(
    () => Object.entries(catalog).flatMap(([m, actions]) => [`${m}.view`, ...actions.map((a) => `${m}.${a}`)]),
    [catalog],
  );

  const [selectedId, setSelectedId] = useState<string | 'new' | null>(null);
  const [name, setName] = useState('');
  const [perms, setPerms] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const selected = roles?.find((r) => r.id === selectedId) ?? null;

  // Pick the first role once the list arrives, so the screen is never blank.
  useEffect(() => {
    if (selectedId === null && roles && roles.length > 0) setSelectedId(roles[0].id);
  }, [roles, selectedId]);

  // Load the chosen role into the form field by field.
  useEffect(() => {
    setNotice(null);
    if (selectedId === 'new') {
      setName('');
      setPerms(new Set());
    } else if (selected) {
      setName(roleName(selected));
      setPerms(new Set(selected.permissions));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only when the choice changes
  }, [selectedId, selected?.id]);

  const toggle = (perm: string) => {
    setPerms((prev) => {
      const next = new Set(prev);
      if (next.has(perm)) {
        next.delete(perm);
        // Closing a menu takes its actions with it.
        if (perm.endsWith('.view')) {
          const menu = perm.split('.')[0];
          for (const p of [...next]) if (p.startsWith(`${menu}.`)) next.delete(p);
        }
      } else {
        next.add(perm);
      }
      return next;
    });
  };

  const setAllMenus = (on: boolean) => {
    setPerms(() => (on ? new Set(Object.keys(catalog).map((m) => `${m}.view`)) : new Set()));
  };

  const setMenuActions = (menu: string, on: boolean) => {
    setPerms((prev) => {
      const next = new Set(prev);
      for (const a of catalog[menu]) {
        if (on) next.add(`${menu}.${a}`);
        else next.delete(`${menu}.${a}`);
      }
      return next;
    });
  };

  const save = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    setNotice(null);
    const body = { name: name.trim(), permissions: normalizePermissions([...perms], known) };
    try {
      if (selectedId === 'new') {
        const created = await onCreate(body);
        await onChanged();
        setSelectedId(created.id);
      } else if (selected) {
        await onUpdate(selected.id, body);
        await onChanged();
      }
    } catch (err) {
      setNotice({ ok: false, text: err instanceof ApiError ? err.message : t.permissions.failed });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!selected || !(await ask({ message: t.permissions.confirmDelete(roleName(selected)), action: 'delete' }))) return;
    try {
      await onRemove(selected.id);
      await onChanged();
      setSelectedId(null);
    } catch (err) {
      // The server explains why, e.g. people still hold it.
      setNotice({ ok: false, text: err instanceof ApiError ? err.message : t.permissions.failed });
    }
  };

  if (loading) return <Spinner />;

  const openMenus = Object.keys(catalog).filter((m) => perms.has(`${m}.view`));

  return (
    <div className="grid gap-5 lg:grid-cols-[16rem_1fr]">
      {/* Roles */}
      <div>
        <Button className="mb-3 w-full" onClick={() => setSelectedId('new')}>
          <Plus size={16} /> {t.permissions.newRole}
        </Button>
        {(roles ?? []).length === 0 && <p className="text-sm text-slate-400">{t.permissions.emptyRoles}</p>}
        <div className="space-y-1">
          {(roles ?? []).map((r) => (
            <button
              key={r.id}
              onClick={() => setSelectedId(r.id)}
              className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-sm transition ${
                selectedId === r.id ? 'border-sky-400 bg-sky-50 text-sky-800' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
              }`}
            >
              <span className="truncate font-medium">{roleName(r)}</span>
              <span className="ml-2 shrink-0 text-xs text-slate-400">{t.permissions.members(r.memberCount)}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Editor */}
      {selectedId === null ? (
        <p className="text-sm text-slate-400">{t.permissions.pickRole}</p>
      ) : (
        <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-5">
          <Input label={t.permissions.roleName} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />

          <section>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">{t.permissions.menusSection}</h3>
                <p className="text-xs text-slate-500">{t.permissions.menusHint}</p>
              </div>
              <div className="flex gap-2 text-xs">
                <button type="button" onClick={() => setAllMenus(true)} className="font-medium text-sky-700 hover:underline">{t.permissions.selectAll}</button>
                <button type="button" onClick={() => setAllMenus(false)} className="font-medium text-slate-500 hover:underline">{t.permissions.clear}</button>
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {Object.keys(catalog).map((menu) => (
                <Check2 key={menu} checked={perms.has(`${menu}.view`)} onChange={() => toggle(`${menu}.view`)} label={t.permissions.menus[menu] ?? menu} />
              ))}
            </div>
          </section>

          <section>
            <h3 className="text-sm font-semibold text-slate-900">{t.permissions.actionsSection}</h3>
            <p className="mb-3 text-xs text-slate-500">{t.permissions.actionsHint}</p>
            {openMenus.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-300 px-3 py-4 text-center text-sm text-slate-400">{t.permissions.noActions}</p>
            ) : (
              <div className="space-y-3">
                {openMenus.map((menu) => (
                  <div key={menu} className="rounded-lg border border-slate-200 px-3 py-2.5">
                    <div className="mb-1.5 flex items-center justify-between">
                      <p className="text-sm font-medium text-slate-800">{t.permissions.menus[menu] ?? menu}</p>
                      {catalog[menu].length > 1 && (
                        <div className="flex gap-2 text-xs">
                          <button type="button" onClick={() => setMenuActions(menu, true)} className="font-medium text-sky-700 hover:underline">{t.permissions.selectAll}</button>
                          <button type="button" onClick={() => setMenuActions(menu, false)} className="font-medium text-slate-500 hover:underline">{t.permissions.clear}</button>
                        </div>
                      )}
                    </div>
                    {catalog[menu].length === 0 ? (
                      <p className="text-xs text-slate-400">{t.permissions.viewOnly}</p>
                    ) : (
                      <div className="grid gap-1.5 sm:grid-cols-2">
                        {catalog[menu].map((action) => {
                          const key = `${menu}.${action}`;
                          return (
                            <Check2
                              key={key}
                              checked={perms.has(key)}
                              onChange={() => toggle(key)}
                              label={t.permissions.special[key] ?? t.permissions.actions[action] ?? action}
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {notice && (
            <p className={`rounded-lg px-3 py-2 text-sm ${notice.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>{notice.text}</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button onClick={save} disabled={busy || !name.trim()}>
              <Check size={16} /> {t.permissions.save}
            </Button>
            {selected && (
              <button type="button" onClick={remove} className="flex items-center gap-1 text-sm text-rose-600 hover:text-rose-700">
                <Trash2 size={14} /> {t.permissions.delete}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Check2({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return (
    <label className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition ${checked ? 'border-sky-300 bg-sky-50 text-slate-900' : 'border-slate-200 text-slate-600 hover:border-slate-300'}`}>
      <input type="checkbox" checked={checked} onChange={onChange} className="h-4 w-4 accent-sky-600" />
      {label}
    </label>
  );
}
