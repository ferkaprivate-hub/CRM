import { useState, type FormEvent } from 'react';
import { KeyRound, Plus, UserCheck, UserX } from 'lucide-react';
import type { AdminMemberDto } from '@edu/contracts';
import { isUzPhone } from '@edu/core';
import { crmApi } from '@/api/resources';
import { ApiError } from '@/api/http';
import { Button, Input, Modal, Select, Spinner } from '@/components/ui';
import { usePlatformRoles, useRefresh, useTeam } from '@/queries/hooks';
import { CRM_KEYS } from '@/queries/keys';
import { formatDateTime } from '@/lib/format';
import { useI18n } from '@/i18n';
import { useCan } from '@/lib/permissions';
import { CredentialsModal, type Credentials } from '@/components/CredentialsModal';
import { ask, notify } from '@/lib/feedback';


/**
 * The people who can sign in to the platform dashboard.
 *
 * Owner only — the server refuses everyone else. A new member's password is
 * generated server-side and shown here exactly once; there is no way to read
 * it back, only to make a new one.
 */
export function TeamTab() {
  const { t } = useI18n();
  const refresh = useRefresh(CRM_KEYS);
  const { data: members, isLoading } = useTeam();
  const { data: roles } = usePlatformRoles();
  const can = useCan();
  const [adding, setAdding] = useState(false);
  const [credentials, setCredentials] = useState<Credentials | null>(null);

  const guard = async (work: () => Promise<void>) => {
    try {
      await work();
      await refresh();
    } catch (err) {
      notify.error(err instanceof ApiError ? err.message : t.crm.team.failed);
    }
  };

  const toggle = async (m: AdminMemberDto) => {
    const disabling = m.status === 'active';
    if (disabling && !(await ask({ message: t.crm.team.confirmDisable(m.fullName), action: 'disable' }))) return;
    void guard(async () => {
      await crmApi.setMemberStatus(m.id, disabling ? 'disabled' : 'active');
    });
  };

  const reset = async (m: AdminMemberDto) => {
    if (!(await ask({ message: t.crm.team.confirmReset(m.fullName), action: 'confirm' }))) return;
    void guard(async () => {
      const { tempPassword } = await crmApi.resetMemberPassword(m.id);
      setCredentials({ name: m.fullName, phone: m.phone, password: tempPassword });
    });
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{t.crm.team.title}</h2>
          <p className="text-sm text-slate-500">{t.crm.team.intro}</p>
        </div>
        {can('team.create') && (
          <Button onClick={() => setAdding(true)}>
            <Plus size={18} /> {t.crm.team.add}
          </Button>
        )}
      </div>

      {isLoading ? (
        <Spinner />
      ) : (
        <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {(members ?? []).map((m) => (
            <div key={m.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-slate-900">
                  {m.fullName}{' '}
                  <span className="ml-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-normal text-slate-600">
                    {m.role === 'owner' ? t.crm.team.roleOwner : t.crm.team.roleMember}
                  </span>
                  {m.status === 'disabled' && (
                    <span className="ml-1 rounded-md bg-rose-50 px-2 py-0.5 text-xs font-normal text-rose-700">{t.crm.team.disabled}</span>
                  )}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {m.role === 'owner' ? t.permissions.owner : (m.roleName ?? t.permissions.noRole)} · {m.phone} · {t.crm.team.lastLogin}: {m.lastLoginAt ? formatDateTime(m.lastLoginAt) : t.crm.team.never}
                </p>
              </div>
              {m.role === 'crm_member' && can('team.update') && (
                <div className="flex flex-wrap items-center gap-1">
                  <div className="w-48">
                    <Select
                      aria-label={t.permissions.role}
                      value={m.roleId ?? ''}
                      onChange={(e) => {
                        const roleId = e.target.value;
                        if (roleId) void guard(async () => { await crmApi.setMemberRole(m.id, roleId); });
                      }}
                    >
                      {!m.roleId && <option value="">{t.permissions.noRole}</option>}
                      {(roles ?? []).map((r) => (
                        <option key={r.id} value={r.id}>{r.name}</option>
                      ))}
                    </Select>
                  </div>
                  <Button variant="secondary" size="sm" onClick={() => reset(m)}>
                    <KeyRound size={14} /> {t.credentials.changePassword}
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => toggle(m)}>
                    {m.status === 'active' ? <UserX size={14} /> : <UserCheck size={14} />}{' '}
                    {m.status === 'active' ? t.crm.team.disable : t.crm.team.enable}
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <Modal open={adding} onClose={() => setAdding(false)} title={t.crm.team.add} size="sm">
        {adding && (
          <AddMember
            roles={roles ?? []}
            onClose={() => setAdding(false)}
            onCreated={async (r) => {
              setAdding(false);
              setCredentials(r);
              await refresh();
            }}
          />
        )}
      </Modal>

      <CredentialsModal credentials={credentials} onClose={() => setCredentials(null)} />
    </div>
  );
}

function AddMember({
  roles,
  onClose,
  onCreated,
}: {
  roles: { id: string; name: string }[];
  onClose: () => void;
  onCreated: (r: Credentials) => void | Promise<void>;
}) {
  const { t } = useI18n();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [roleId, setRoleId] = useState(roles[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (fullName.trim().length < 2 || !isUzPhone(phone) || busy) {
      setError(t.leadForm.invalidPhone);
      return;
    }
    if (!roleId) {
      setError(t.permissions.emptyRoles);
      return;
    }
    setBusy(true);
    try {
      const { member, tempPassword } = await crmApi.addMember({ fullName: fullName.trim(), phone, roleId });
      await onCreated({ name: member.fullName, phone: member.phone, password: tempPassword });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.crm.team.failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-4">
      <Input label={t.crm.team.fullName} value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={200} autoFocus />
      <Input label={t.crm.team.phone} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="90 123 45 67" inputMode="tel" maxLength={20} />
      <Select label={t.permissions.role} value={roleId} onChange={(e) => setRoleId(e.target.value)}>
        {roles.length === 0 && <option value="">{t.permissions.emptyRoles}</option>}
        {roles.map((r) => (
          <option key={r.id} value={r.id}>{r.name}</option>
        ))}
      </Select>
      {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>{t.common.cancel}</Button>
        <Button type="submit" disabled={busy}>{t.common.save}</Button>
      </div>
    </form>
  );
}
