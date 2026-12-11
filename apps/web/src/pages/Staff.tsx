import { useState, type FormEvent } from 'react';
import { staffApi } from '@/api/resources';
import { useOffices, useRefresh, useRoles, useStaff } from '@/queries/hooks';
import { qk } from '@/queries/keys';
import { ApiError } from '@/api/http';
import { PageHeader, Button, Modal, Input, Select, Badge, EmptyState, Spinner } from '@/components/ui';
import { UserPlus, Search, Pencil, Trash2, Building2, UserCircle, KeyRound } from 'lucide-react';
import type { Profile } from '@/types/database';
import { useI18n } from '@/i18n';
import { useCan } from '@/lib/permissions';
import { useRoleName } from '@/lib/roleName';
import { useAuth } from '@/lib/auth';
import { CredentialsModal, type Credentials } from '@/components/CredentialsModal';
import { ask, notify } from '@/lib/feedback';
import { phoneCardLabels } from '@/lib/phoneCards';

const STAFF_KEYS = [qk.staff.all];

interface StaffForm {
  fullName: string;
  position: string;
  /** The role they hold. The director holds none and cannot be given one. */
  roleId: string;
  officeId: string;
  phone: string;
}

const emptyForm: StaffForm = {
  fullName: '',
  position: '',
  roleId: '',
  officeId: '',
  phone: '',
};

export function Staff() {
  const can = useCan();
  const { t } = useI18n();
  const { data: staffData, isLoading: loading } = useStaff({ pageSize: 100 });
  const staff = staffData?.items ?? [];
  const { data: officeData } = useOffices({ pageSize: 100 });
  const offices = officeData?.items ?? [];
  const { user } = useAuth();
  // Sign-in details, shown once after creating an account or changing its
  // password, and never stored anywhere in readable form.
  const [credentials, setCredentials] = useState<Credentials | null>(null);
  // The director's own row is theirs alone to edit; the server refuses anyone else.
  const mayTouch = (s: Profile) => !s.isDirector || Boolean(user?.isDirector);
  const refresh = useRefresh(STAFF_KEYS);
  const [search, setSearch] = useState('');
  const [officeFilter, setOfficeFilter] = useState('all');
  const [roleFilter, setRoleFilter] = useState('all');
  const { data: roles } = useRoles(can('staff.create', 'staff.update'));
  const roleName = useRoleName();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Profile | null>(null);
  const [form, setForm] = useState<StaffForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);




  const openAdd = () => {
    setEditing(null);
    setForm(emptyForm);
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (s: Profile) => {
    setEditing(s);
    setForm({
      fullName: s.fullName,
      position: s.position ?? '',
      roleId: s.roleId ?? '',
      officeId: s.officeId ?? '',
      phone: s.phone ?? '',
    });
    setError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);

    const payload = {
      fullName: form.fullName,
      position: form.position,
      // The director has no role, and the server refuses to give them one.
      ...(editing?.isDirector ? {} : { roleId: form.roleId }),
      officeId: form.officeId || null,
      phone: form.phone || null,
    };

    try {
      if (editing) {
        await staffApi.update(editing.id, payload);
      } else {
        // Creates a REAL account. The old screen inserted a profile row with no
        // backing auth user, so everyone it "added" could never sign in.
        const created = await staffApi.create(payload);
        setCredentials({ name: created.user.fullName, phone: created.user.phone, password: created.tempPassword });
      }
      setModalOpen(false);
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.staff.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  /** A new random password; the old one stops working and their sessions end. */
  const changePassword = async (s: Profile) => {
    if (!(await ask({ message: t.credentials.confirmChange(s.fullName), action: 'confirm' }))) return;
    try {
      const result = await staffApi.resetPassword(s.id);
      setCredentials({ name: s.fullName, phone: s.phone, password: result.tempPassword });
    } catch (err) {
      notify.error(err instanceof ApiError ? err.message : t.credentials.changeFailed);
    }
  };

  const handleDelete = async (s: Profile) => {
    if (!(await ask({ message: t.staff.confirmDelete(s.fullName), action: 'delete' }))) return;
    // Disables rather than deletes: a hard delete would cascade through
    // action_logs and erase the audit trail of everything they did.
    await staffApi.remove(s.id);
    await refresh();
  };

  const getOfficeName = (officeId: string | null) =>
    offices.find((o) => o.id === officeId)?.name ?? t.staff.unassigned;

  const filtered = staff.filter((s) => {
    const matchesSearch =
      !search ||
      s.fullName.toLowerCase().includes(search.toLowerCase()) ||
      s.position?.toLowerCase().includes(search.toLowerCase()) ||
      s.phone?.toLowerCase().includes(search.toLowerCase());
    const matchesOffice = officeFilter === 'all' || s.officeId === officeFilter;
    const matchesRole =
      roleFilter === 'all' || (roleFilter === 'director' ? s.isDirector : s.roleId === roleFilter);
    return matchesSearch && matchesOffice && matchesRole;
  });

  return (
    <div>
      <PageHeader
        title={t.staff.title}
        subtitle={t.staff.subtitle}
        action={can('staff.create') &&
          <Button onClick={openAdd}>
            <UserPlus size={18} /> {t.staff.add}
          </Button>
        }
      />

      {/* Filters */}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.staff.searchPlaceholder}
            className="w-full rounded-lg border border-slate-300 py-2 pl-10 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
          />
        </div>
        <select
          value={officeFilter}
          onChange={(e) => setOfficeFilter(e.target.value)}
          className="max-w-[16rem] truncate rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
        >
          <option value="all">{t.common.allOffices}</option>
          {offices.map((o) => (
            <option key={o.id} value={o.id}>{o.name}</option>
          ))}
        </select>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
        >
          <option value="all">{t.staff.allRoles}</option>
          <option value="director">{t.permissions.kinds.director}</option>
          {(roles ?? []).map((r) => (
            <option key={r.id} value={r.id}>{roleName(r)}</option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <Spinner />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<UserCircle size={32} />}
            title={t.staff.emptyTitle}
            description={t.staff.emptyBody}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full phone-cards" style={phoneCardLabels([t.common.name, t.staff.position, t.common.office, t.common.contact, t.staff.role, t.common.actions])}>
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-6 py-3">{t.common.name}</th>
                  <th className="px-6 py-3">{t.staff.position}</th>
                  <th className="px-6 py-3">{t.common.office}</th>
                  <th className="px-6 py-3">{t.common.contact}</th>
                  <th className="px-6 py-3">{t.staff.role}</th>
                  <th className="px-6 py-3 text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((s) => (
                  <tr key={s.id} className="transition hover:bg-slate-50/50">
                    <td data-phone="title" className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        {s.avatarUrl ? (
                          <img src={s.avatarUrl} alt="" className="h-9 w-9 rounded-full object-cover" />
                        ) : (
                          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-violet-100 text-sm font-semibold text-violet-700">
                            {s.fullName?.charAt(0) ?? '?'}
                          </div>
                        )}
                        <p className="font-medium text-slate-900">{s.fullName}</p>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-600">{s.position || '—'}</td>
                    <td className="px-6 py-4 text-sm text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        <Building2 size={14} className="text-slate-400" />
                        {getOfficeName(s.officeId)}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-600">{s.phone || '—'}</td>
                    <td className="px-6 py-4">
                      <Badge
                        status={s.isDirector ? 'active' : 'inactive'}
                        label={s.isDirector ? t.permissions.kinds.director : s.roleName ? roleName({ name: s.roleName, code: (roles ?? []).find((r) => r.id === s.roleId)?.code ?? null }) : t.permissions.noRole}
                      />
                    </td>
                    <td data-phone="actions" className="px-6 py-4">
                      <div className="flex justify-end gap-1">
                        {can('staff.update') && mayTouch(s) && (
                          <button
                            onClick={() => openEdit(s)}
                            className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600"
                            title={t.common.edit}
                          >
                            <Pencil size={16} />
                          </button>
                        )}
                        {can('staff.update') && mayTouch(s) && (
                          <button
                            onClick={() => changePassword(s)}
                            className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-amber-600"
                            title={t.credentials.changePassword}
                            aria-label={t.credentials.changePassword}
                          >
                            <KeyRound size={16} />
                          </button>
                        )}
                        {can('staff.delete') && !s.isDirector && (
                          <button
                            onClick={() => handleDelete(s)}
                            className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600"
                            title={t.common.delete}
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add/Edit Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? t.staff.editTitle : t.staff.add} size="lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input label={`${t.common.fullName} *`} required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
            <Input label={`${t.staff.position} *`} required value={form.position} onChange={(e) => setForm({ ...form, position: e.target.value })} />
            <Input label={t.common.phone} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            {editing?.isDirector ? (
              <Input label={t.staff.role} value={t.permissions.director} disabled />
            ) : (
              <Select label={`${t.staff.role} *`} required value={form.roleId} onChange={(e) => setForm({ ...form, roleId: e.target.value })}>
                <option value="">—</option>
                {(roles ?? []).map((r) => (
                  <option key={r.id} value={r.id}>{roleName(r)}</option>
                ))}
              </Select>
            )}
            <Select label={t.common.office} value={form.officeId} onChange={(e) => setForm({ ...form, officeId: e.target.value })}>
              <option value="">{t.staff.unassigned}</option>
              {offices.map((o) => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </Select>
          </div>
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>{t.common.cancel}</Button>
            <Button type="submit" disabled={saving}>{saving ? t.common.saving : editing ? t.common.saveChanges : t.staff.add}</Button>
          </div>
        </form>
      </Modal>

      <CredentialsModal credentials={credentials} onClose={() => setCredentials(null)} />
    </div>
  );
}
