import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '@/lib/supabase';
import { logAction } from '@/lib/logger';
import { useAuth } from '@/lib/auth';
import { PageHeader, Button, Modal, Input, Select, Badge, EmptyState, Spinner } from '@/components/ui';
import { UserPlus, Search, Pencil, Trash2, Building2, UserCircle } from 'lucide-react';
import type { Profile, Office } from '@/types/database';

interface StaffForm {
  full_name: string;
  position: string;
  role: 'admin' | 'member';
  office_id: string;
  phone: string;
}

const emptyForm: StaffForm = {
  full_name: '',
  position: '',
  role: 'member',
  office_id: '',
  phone: '',
};

export function Staff() {
  const { organization } = useAuth();
  const [staff, setStaff] = useState<Profile[]>([]);
  const [offices, setOffices] = useState<Office[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [officeFilter, setOfficeFilter] = useState('all');
  const [roleFilter, setRoleFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Profile | null>(null);
  const [form, setForm] = useState<StaffForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchStaff = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('profiles')
      .select('*, office:offices(*)')
      .eq('organization_id', organization?.id)
      .order('created_at', { ascending: false });
    if (error) setError(error.message);
    setStaff(data ?? []);
    setLoading(false);
  };

  const fetchOffices = async () => {
    const { data } = await supabase
      .from('offices')
      .select('*')
      .eq('is_active', true)
      .order('name');
    setOffices(data ?? []);
  };

  useEffect(() => {
    fetchStaff();
    fetchOffices();
  }, []);

  const openAdd = () => {
    setEditing(null);
    setForm(emptyForm);
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (s: Profile) => {
    setEditing(s);
    setForm({
      full_name: s.full_name,
      position: s.position,
      role: s.role,
      office_id: s.office_id ?? '',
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
      full_name: form.full_name,
      position: form.position,
      role: form.role,
      office_id: form.office_id || null,
      phone: form.phone || null,
    };

    let updateError: string | null = null;

    if (editing) {
      const { error } = await supabase.from('profiles').update(payload).eq('id', editing.id);
      if (error) {
        updateError = error.message;
        setError(error.message);
      } else {
        await logAction({
          entity_type: 'staff',
          entity_id: editing.id,
          entity_name: form.full_name,
          action: 'updated',
          description: `Staff profile updated for ${form.full_name}`,
        });
      }
    } else {
      const { data, error } = await supabase
        .from('profiles')
        .insert({ ...payload, organization_id: organization?.id })
        .select()
        .single();
      if (error) {
        updateError = error.message;
        setError(error.message);
      } else {
        await logAction({
          entity_type: 'staff',
          entity_id: data.id,
          entity_name: form.full_name,
          action: 'created',
          description: `New staff member ${form.full_name} added`,
        });
      }
    }

    setSaving(false);
    if (!updateError) {
      setModalOpen(false);
      fetchStaff();
    }
  };

  const handleDelete = async (s: Profile) => {
    if (!confirm(`Remove ${s.full_name} from staff?`)) return;
    await supabase.from('profiles').delete().eq('id', s.id);
    await logAction({
      entity_type: 'staff',
      entity_id: s.id,
      entity_name: s.full_name,
      action: 'deleted',
      description: `Staff member ${s.full_name} removed`,
    });
    fetchStaff();
  };

  const getOfficeName = (officeId: string | null) =>
    offices.find((o) => o.id === officeId)?.name ?? 'Unassigned';

  const filtered = staff.filter((s) => {
    const matchesSearch =
      !search ||
      s.full_name.toLowerCase().includes(search.toLowerCase()) ||
      s.position?.toLowerCase().includes(search.toLowerCase()) ||
      s.phone?.toLowerCase().includes(search.toLowerCase());
    const matchesOffice = officeFilter === 'all' || s.office_id === officeFilter;
    const matchesRole = roleFilter === 'all' || s.role === roleFilter;
    return matchesSearch && matchesOffice && matchesRole;
  });

  return (
    <div>
      <PageHeader
        title="Staff"
        subtitle="Manage staff members and assign them to offices."
        action={
          <Button onClick={openAdd}>
            <UserPlus size={18} /> Add Staff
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
            placeholder="Search by name, position, or phone..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-10 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
          />
        </div>
        <select
          value={officeFilter}
          onChange={(e) => setOfficeFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
        >
          <option value="all">All Offices</option>
          {offices.map((o) => (
            <option key={o.id} value={o.id}>{o.name}</option>
          ))}
        </select>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
        >
          <option value="all">All Roles</option>
          <option value="admin">Admin</option>
          <option value="member">Member</option>
        </select>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <Spinner />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<UserCircle size={32} />}
            title="No staff yet"
            description="Add your first staff member and assign them to an office."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-6 py-3">Name</th>
                  <th className="px-6 py-3">Position</th>
                  <th className="px-6 py-3">Office</th>
                  <th className="px-6 py-3">Contact</th>
                  <th className="px-6 py-3">Role</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((s) => (
                  <tr key={s.id} className="transition hover:bg-slate-50/50">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        {s.avatar_url ? (
                          <img src={s.avatar_url} alt="" className="h-9 w-9 rounded-full object-cover" />
                        ) : (
                          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-violet-100 text-sm font-semibold text-violet-700">
                            {s.full_name?.charAt(0) ?? '?'}
                          </div>
                        )}
                        <p className="font-medium text-slate-900">{s.full_name}</p>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-600">{s.position || '—'}</td>
                    <td className="px-6 py-4 text-sm text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        <Building2 size={14} className="text-slate-400" />
                        {getOfficeName(s.office_id)}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-600">{s.phone || '—'}</td>
                    <td className="px-6 py-4">
                      <Badge
                        status={s.role === 'admin' ? 'active' : 'inactive'}
                        label={s.role === 'admin' ? 'Admin' : 'Member'}
                      />
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex justify-end gap-1">
                        <button
                          onClick={() => openEdit(s)}
                          className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600"
                          title="Edit"
                        >
                          <Pencil size={16} />
                        </button>
                        <button
                          onClick={() => handleDelete(s)}
                          className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600"
                          title="Delete"
                        >
                          <Trash2 size={16} />
                        </button>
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
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Staff' : 'Add Staff'} size="lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input label="Full Name *" required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
            <Input label="Position *" required value={form.position} onChange={(e) => setForm({ ...form, position: e.target.value })} />
            <Input label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            <Select label="Role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as 'admin' | 'member' })}>
              <option value="member">Member</option>
              <option value="admin">Admin</option>
            </Select>
            <Select label="Office" value={form.office_id} onChange={(e) => setForm({ ...form, office_id: e.target.value })}>
              <option value="">Unassigned</option>
              {offices.map((o) => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </Select>
          </div>
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Staff'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
