import { useEffect, useState } from 'react';
import {
  LayoutDashboard, Building2, School, Users, BarChart3, LogOut,
  CheckCircle2, XCircle, Clock, Phone, Briefcase, Eye,
  TrendingUp, UserPlus, AlertCircle, Copy, Check,
  ChevronLeft, ChevronRight, Filter, X, Search,
  MessageCircle, Save,
} from 'lucide-react';
import { adminApi } from '@/api/resources';
import { ApiError } from '@/api/http';
import { useAuth } from '@/lib/auth';
import { Button, Input, Modal, Badge, Spinner, Select } from '@/components/ui';
import { ProfileEditor } from '@/components/ProfileEditor';
import { ChatWidget } from '@/components/ChatWidget';
import { normalizePhone } from '@edu/core';
import type { RegistrationRequest, Organization } from '@/types/database';

type AdminTab = 'overview' | 'requests' | 'organizations' | 'analytics' | 'livechat';

export function AdminDashboard() {
  const { user: profile, signOut } = useAuth();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [profileOpen, setProfileOpen] = useState(false);
  const [requests, setRequests] = useState<RegistrationRequest[]>([]);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  type DailyVisits = { day: string; visits: number; uniqueVisitors: number };
  const [visits, setVisits] = useState<DailyVisits[]>([]);
  const [loading, setLoading] = useState(true);
  const [approveModal, setApproveModal] = useState<RegistrationRequest | null>(null);

  const fetchData = async () => {
    setLoading(true);
    const [reqRes, orgRes, visitRes] = await Promise.all([
      adminApi.registrations({ pageSize: 100 }),
      adminApi.organizations({ pageSize: 100 }),
      // Aggregated by the server. The old version pulled 1000 raw rows and
      // grouped them here, which was both slow and wrong past 1000 visits.
      adminApi.visits(30),
    ]);
    setRequests(reqRes.items as RegistrationRequest[]);
    setOrganizations(orgRes.items as unknown as Organization[]);
    setVisits(visitRes);
    setLoading(false);
  };

  useEffect(() => { fetchData(); }, []);

  // Rejecting used to fire and forget: the row kept its "pending" badge and the
  // counters kept their old numbers until the page was reloaded by hand.
  const handleReject = async (id: string) => {
    await adminApi.reject(id);
    await fetchData();
  };

  const pendingRequests = requests.filter(r => r.status === 'pending');
  const approvedRequests = requests.filter(r => r.status === 'approved');
  const courseCenters = organizations.filter(o => o.type === 'course_center');
  const privateSchools = organizations.filter(o => o.type === 'private_school');

  const visitCount = visits.reduce((sum, v) => sum + v.visits, 0);
  const uniqueVisitors = visits.reduce((sum, v) => sum + v.uniqueVisitors, 0);

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white">
              <LayoutDashboard size={20} />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">Platform Admin</h1>
              <p className="text-xs text-slate-400">Platform Management</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setProfileOpen(true)} className="flex items-center gap-2 rounded-lg p-1 transition hover:bg-slate-100">
              {profile?.avatarUrl ? (
                <img src={profile.avatarUrl} alt="" className="h-8 w-8 rounded-full object-cover" />
              ) : (
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-200 text-sm font-medium text-slate-600">
                  {profile?.fullName?.charAt(0) ?? 'A'}
                </div>
              )}
              <span className="hidden text-sm font-medium text-slate-700 sm:block">{profile?.fullName ?? 'Admin'}</span>
            </button>
            <Button variant="ghost" size="sm" onClick={signOut}>
              <LogOut size={16} /> Sign Out
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {/* Tabs */}
        <div className="mb-6 flex gap-1 overflow-x-auto rounded-xl bg-white p-1.5 shadow-sm">
          <TabButton active={tab === 'overview'} onClick={() => setTab('overview')} icon={<LayoutDashboard size={18} />} label="Overview" />
          <TabButton active={tab === 'requests'} onClick={() => setTab('requests')} icon={<Users size={18} />} label={`Requests${pendingRequests.length > 0 ? ` (${pendingRequests.length})` : ''}`} />
          <TabButton active={tab === 'organizations'} onClick={() => setTab('organizations')} icon={<Building2 size={18} />} label="Organizations" />
          <TabButton active={tab === 'analytics'} onClick={() => setTab('analytics')} icon={<BarChart3 size={18} />} label="Analytics" />
          <TabButton active={tab === 'livechat'} onClick={() => setTab('livechat')} icon={<MessageCircle size={18} />} label="Live Chat" />
        </div>

        {loading ? <Spinner /> : (
          <>
            {tab === 'overview' && (
              <OverviewTab
                pendingCount={pendingRequests.length}
                approvedCount={approvedRequests.length}
                orgCount={organizations.length}
                courseCenterCount={courseCenters.length}
                privateSchoolCount={privateSchools.length}
                visitCount={visitCount}
                uniqueVisitorCount={uniqueVisitors}
                recentRequests={requests.slice(0, 5)}
              />
            )}
            {tab === 'requests' && (
              <RequestsTab requests={requests} onApprove={(r) => setApproveModal(r)} onReject={handleReject} />
            )}
            {tab === 'organizations' && (
              <OrganizationsTab />
            )}
            {tab === 'analytics' && (
              <AnalyticsTab visits={visits} uniqueVisitors={uniqueVisitors} totalRegistrations={requests.length} />
            )}
            {tab === 'livechat' && (
              <LiveChatTab />
            )}
          </>
        )}
      </div>

      {approveModal && (
        <ApproveModal
          request={approveModal}
          onClose={() => setApproveModal(null)}
          // Refresh behind the modal, but leave it open: the generated password
          // is shown exactly once, and closing here threw it away before
          // anyone could read it.
          onApproved={() => { void fetchData(); }}
        />
      )}

      <ProfileEditor open={profileOpen} onClose={() => setProfileOpen(false)} />

      <ChatWidget />
    </div>
  );
}

function TabButton({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button
      onClick={onClick}
      className={`flex shrink-0 items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
        active ? 'bg-sky-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

function StatCard({ icon, label, value, color }: { icon: React.ReactNode; label: string; value: number | string; color: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-slate-500">{label}</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
        </div>
        <div className={`flex h-12 w-12 items-center justify-center rounded-xl ${color}`}>
          {icon}
        </div>
      </div>
    </div>
  );
}

function OverviewTab({ pendingCount, approvedCount, orgCount, courseCenterCount, privateSchoolCount, visitCount, recentRequests }: {
  pendingCount: number; approvedCount: number; orgCount: number; courseCenterCount: number; privateSchoolCount: number; visitCount: number; uniqueVisitorCount: number; recentRequests: RegistrationRequest[];
}) {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={<Clock size={24} className="text-amber-600" />} label="Pending Requests" value={pendingCount} color="bg-amber-50" />
        <StatCard icon={<CheckCircle2 size={24} className="text-emerald-600" />} label="Approved" value={approvedCount} color="bg-emerald-50" />
        <StatCard icon={<Building2 size={24} className="text-sky-600" />} label="Organizations" value={orgCount} color="bg-sky-50" />
        <StatCard icon={<TrendingUp size={24} className="text-violet-600" />} label="Total Visits" value={visitCount} color="bg-violet-50" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard icon={<Building2 size={24} className="text-sky-600" />} label="Course Centers" value={courseCenterCount} color="bg-sky-50" />
        <StatCard icon={<School size={24} className="text-emerald-600" />} label="Private Schools" value={privateSchoolCount} color="bg-emerald-50" />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="mb-4 text-lg font-semibold text-slate-900">Recent Registration Requests</h3>
        {recentRequests.length === 0 ? (
          <p className="text-sm text-slate-400">No requests yet.</p>
        ) : (
          <div className="space-y-3">
            {recentRequests.map((req) => (
              <div key={req.id} className="flex items-center justify-between rounded-lg border border-slate-100 p-3">
                <div className="flex items-center gap-3">
                  <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${req.orgType === 'course_center' ? 'bg-sky-50 text-sky-600' : 'bg-emerald-50 text-emerald-600'}`}>
                    {req.orgType === 'course_center' ? <Building2 size={20} /> : <School size={20} />}
                  </div>
                  <div>
                    <p className="text-sm font-medium text-slate-900">{req.orgName}</p>
                    <p className="text-xs text-slate-500">{req.fullName} · {req.position}</p>
                  </div>
                </div>
                <Badge status={req.status} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function RequestsTab({ requests, onApprove, onReject }: {
  requests: RegistrationRequest[];
  onApprove: (r: RegistrationRequest) => void;
  onReject: (id: string) => Promise<void>;
}) {
  if (requests.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-12 text-center shadow-sm">
        <Users size={32} className="mx-auto mb-3 text-slate-300" />
        <h3 className="text-base font-semibold text-slate-900">No registration requests</h3>
        <p className="mt-1 text-sm text-slate-500">New requests will appear here for review.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {requests.map((req) => (
        <div key={req.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4">
              <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${req.orgType === 'course_center' ? 'bg-sky-50 text-sky-600' : 'bg-emerald-50 text-emerald-600'}`}>
                {req.orgType === 'course_center' ? <Building2 size={24} /> : <School size={24} />}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold text-slate-900">{req.orgName}</h3>
                  <Badge status={req.status} />
                </div>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-500">
                  <span className="flex items-center gap-1"><Users size={12} /> {req.fullName}</span>
                  <span className="flex items-center gap-1"><Briefcase size={12} /> {req.position}</span>
                  <span className="flex items-center gap-1"><Phone size={12} /> {req.phone}</span>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  {req.orgType === 'course_center' ? 'Course Center' : 'Private School'} · Submitted {new Date(req.createdAt).toLocaleDateString()}
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              {req.status === 'pending' && (
                <>
                  <Button size="sm" onClick={() => onApprove(req)}>
                    <CheckCircle2 size={16} /> Approve
                  </Button>
                  <Button variant="danger" size="sm" onClick={() => onReject(req.id)}>
                    <XCircle size={16} /> Reject
                  </Button>
                </>
              )}
              {req.status === 'approved' && req.phone && (
                <div className="flex items-center gap-2 text-sm text-emerald-600">
                  <CheckCircle2 size={16} />
                  Approved · {req.phone}
                </div>
              )}
              {req.status === 'rejected' && (
                <div className="flex items-center gap-2 text-sm text-rose-600">
                  <XCircle size={16} /> Rejected
                </div>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function OrganizationsTab() {
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(0);
  const [perPage, setPerPage] = useState(10);
  const [total, setTotal] = useState(0);
  const [typeFilter, setTypeFilter] = useState<'all' | 'course_center' | 'private_school'>('all');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => { setPage(0); }, [typeFilter, fromDate, toDate, debouncedSearch, perPage]);

  useEffect(() => {
    const fetchOrgs = async () => {
      setLoading(true);
      const res = await adminApi.organizations({
        type: typeFilter === 'all' ? undefined : typeFilter,
        search: debouncedSearch || undefined,
        page: page + 1,
        pageSize: perPage,
      });
      setOrgs(res.items as unknown as Organization[]);
      setTotal(res.total);
      setLoading(false);
    };
    fetchOrgs();
  }, [page, perPage, typeFilter, fromDate, toDate, debouncedSearch]);

  const totalPages = Math.ceil(total / perPage);
  const rangeStart = total === 0 ? 0 : page * perPage + 1;
  const rangeEnd = Math.min((page + 1) * perPage, total);

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-end">
        <div className="flex items-center gap-2 text-sm font-medium text-slate-700">
          <Filter size={16} /> Filters
        </div>
        <div className="flex-1 sm:max-w-xs">
          <label className="mb-1.5 block text-sm font-medium text-slate-700">Search by name</label>
          <div className="relative">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="e.g. Bright Future Academy"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 transition focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
            />
          </div>
        </div>
        <div className="flex-1 sm:max-w-xs">
          <Select
            label="Organization type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | 'course_center' | 'private_school')}
          >
            <option value="all">All types</option>
            <option value="course_center">Course Centers</option>
            <option value="private_school">Private Schools</option>
          </Select>
        </div>
        <div className="flex-1 sm:max-w-[12rem]">
          <Input
            label="From date"
            type="date"
            value={fromDate}
            max={toDate || undefined}
            onChange={(e) => setFromDate(e.target.value)}
          />
        </div>
        <div className="flex-1 sm:max-w-[12rem]">
          <Input
            label="To date"
            type="date"
            value={toDate}
            min={fromDate || undefined}
            onChange={(e) => setToDate(e.target.value)}
          />
        </div>
        {(fromDate || toDate || search) && (
          <Button variant="secondary" size="md" onClick={() => { setFromDate(''); setToDate(''); setSearch(''); }}>
            <X size={16} /> Clear filters
          </Button>
        )}
        <div className="flex-1 sm:max-w-[8rem]">
          <Select
            label="Per page"
            value={String(perPage)}
            onChange={(e) => setPerPage(Number(e.target.value))}
          >
            <option value="10">10</option>
            <option value="25">25</option>
            <option value="50">50</option>
            <option value="100">100</option>
          </Select>
        </div>
      </div>

      {/* Count summary */}
      <div className="flex items-center justify-between px-1">
        <p className="text-sm text-slate-500">
          {loading ? 'Loading…' : (
            <>
              Showing <span className="font-medium text-slate-700">{rangeStart}–{rangeEnd}</span> of{' '}
              <span className="font-medium text-slate-700">{total.toLocaleString()}</span> organizations
            </>
          )}
        </p>
        {total > 0 && (
          <p className="text-sm text-slate-400">Page {page + 1} of {totalPages}</p>
        )}
      </div>

      {/* Grid */}
      {loading ? (
        <Spinner />
      ) : orgs.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center shadow-sm">
          <Building2 size={32} className="mx-auto mb-3 text-slate-300" />
          <h3 className="text-base font-semibold text-slate-900">No organizations found</h3>
          <p className="mt-1 text-sm text-slate-500">Try adjusting your filters.</p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {orgs.map((org) => (
            <div key={org.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-start justify-between">
                <div className={`flex h-12 w-12 items-center justify-center rounded-xl ${org.type === 'course_center' ? 'bg-sky-50 text-sky-600' : 'bg-emerald-50 text-emerald-600'}`}>
                  {org.type === 'course_center' ? <Building2 size={24} /> : <School size={24} />}
                </div>
                <Badge status={org.status} />
              </div>
              <h3 className="mt-3 font-semibold text-slate-900">{org.name}</h3>
              <p className="mt-0.5 text-sm text-slate-500">
                {org.type === 'course_center' ? 'Course Center' : 'Private School'}
              </p>
              {org.phone && <p className="mt-2 flex items-center gap-1 text-xs text-slate-400"><Phone size={12} /> {org.phone}</p>}
              <p className="mt-2 text-xs text-slate-400">Created {new Date(org.createdAt).toLocaleDateString()}</p>
            </div>
          ))}
        </div>
      )}

      {/* Pagination */}
      {!loading && totalPages > 1 && (
        <div className="flex items-center justify-center gap-4 pt-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={page === 0}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft size={16} /> Previous
          </Button>
          <span className="text-sm text-slate-500">Page {page + 1} of {totalPages}</span>
          <Button
            variant="secondary"
            size="sm"
            disabled={page >= totalPages - 1}
            onClick={() => setPage(page + 1)}
          >
            Next <ChevronRight size={16} />
          </Button>
        </div>
      )}
    </div>
  );
}

function AnalyticsTab({ visits, uniqueVisitors, totalRegistrations }: {
  visits: { day: string; visits: number; uniqueVisitors: number }[];
  uniqueVisitors: number;
  totalRegistrations: number;
}) {
  // Already grouped by day on the server; just take the tail for the chart.
  const recent = visits.slice(-7);
  const dailyVisits = recent.map((v) => v.visits);
  const maxDaily = Math.max(...dailyVisits, 1);
  const totalVisits = visits.reduce((sum, v) => sum + v.visits, 0);

  const conversionRate =
    totalVisits > 0 ? ((totalRegistrations / totalVisits) * 100).toFixed(1) : '0';

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard icon={<Eye size={24} className="text-sky-600" />} label="Total Page Visits" value={totalVisits} color="bg-sky-50" />
        <StatCard icon={<Users size={24} className="text-violet-600" />} label="Unique Visitors" value={uniqueVisitors} color="bg-violet-50" />
        <StatCard icon={<UserPlus size={24} className="text-emerald-600" />} label="Registrations" value={totalRegistrations} color="bg-emerald-50" />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="mb-4 text-lg font-semibold text-slate-900">Visits (Last 7 Days)</h3>
        <div className="flex items-end justify-between gap-2" style={{ height: '200px' }}>
          {dailyVisits.map((count, i) => (
            <div key={i} className="flex flex-1 flex-col items-center gap-2">
              <div className="flex w-full flex-1 items-end">
                <div
                  className="w-full rounded-t-md bg-sky-500 transition-all"
                  style={{ height: `${(count / maxDaily) * 100}%`, minHeight: count > 0 ? '4px' : '0' }}
                  title={`${count} visits`}
                />
              </div>
              <span className="text-xs text-slate-400">
                {new Date(`${recent[i].day}T00:00:00`).toLocaleDateString('en', { weekday: 'short' })}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="mb-4 text-lg font-semibold text-slate-900">Conversion Rate</h3>
        <div className="flex items-center gap-4">
          <div className="flex h-20 w-20 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
            <span className="text-xl font-bold">{conversionRate}%</span>
          </div>
          <p className="text-sm text-slate-500">
            {totalRegistrations} registrations from {totalVisits} visits
          </p>
        </div>
      </div>
    </div>
  );
}

function ApproveModal({ request, onClose, onApproved }: {
  request: RegistrationRequest;
  onClose: () => void;
  onApproved: () => void;
}) {
  // The server generates the password and returns it once; the client no
  // longer invents one, and it is never stored anywhere.
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [smsStatus, setSmsStatus] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const loginPhone = normalizePhone(request.phone);

  const handleApprove = async () => {
    setLoading(true);
    setError(null);

    try {
      // One transactional call. The old flow made four separate requests with
      // compensating deletes, and its "already approved?" check sat outside any
      // lock, so two quick clicks could create two organizations.
      const result = await adminApi.approve(request.id);
      setPassword(result.tempPassword);
      setSmsStatus(result.sms.status);
      setSuccess(true);
      onApproved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not approve this request.');
    } finally {
      setLoading(false);
    }
  };

  const copyCreds = () => {
    navigator.clipboard.writeText(`Login: ${loginPhone}\nPassword: ${password}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Modal open onClose={onClose} title={`Approve ${request.orgName}`} size="sm">
      {success ? (
        <div className="text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100">
            <CheckCircle2 size={36} className="text-emerald-600" />
          </div>
          <h3 className="text-lg font-bold text-slate-900">Account Created!</h3>
          <p className="mt-2 text-sm text-slate-500">{smsStatus}</p>
          <div className="mt-4 rounded-lg bg-slate-50 p-4 text-left text-sm">
            <p className="font-medium text-slate-700">Login credentials:</p>
            <p className="mt-1 text-slate-600">Phone: {loginPhone}</p>
            <p className="text-slate-600">Password: {password}</p>
            <button onClick={copyCreds} className="mt-2 flex items-center gap-1 text-xs text-sky-600 hover:text-sky-700">
              {copied ? <Check size={12} /> : <Copy size={12} />}
              {copied ? 'Copied!' : 'Copy credentials'}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-lg bg-slate-50 p-4">
            <div className="flex items-center gap-3">
              <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${request.orgType === 'course_center' ? 'bg-sky-50 text-sky-600' : 'bg-emerald-50 text-emerald-600'}`}>
                {request.orgType === 'course_center' ? <Building2 size={20} /> : <School size={20} />}
              </div>
              <div>
                <p className="font-medium text-slate-900">{request.orgName}</p>
                <p className="text-xs text-slate-500">{request.fullName} · {request.position} · {request.phone}</p>
              </div>
            </div>
          </div>

          <div className="rounded-lg bg-sky-50 px-4 py-3 text-sm">
            <span className="font-medium text-sky-700">Login phone: </span>
            <span className="text-slate-700">{loginPhone}</span>
            <p className="mt-0.5 text-xs text-slate-500">The user will sign in with this phone number.</p>
          </div>
          <p className="text-xs text-slate-500">
            A temporary password is generated by the server when you approve, and
            shown here once. It is never stored, so copy it before closing.
          </p>
          <div className="flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">
            <AlertCircle size={14} />
            These credentials will be sent via SMS to {loginPhone} (if SMS provider is configured).
          </div>
          {error && (
            <div className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600">{error}</div>
          )}
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose} className="flex-1">Cancel</Button>
            <Button onClick={handleApprove} disabled={loading} className="flex-1">
              {loading ? 'Creating...' : 'Create Account & Send'}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function _generatePassword(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  let pass = '';
  for (let i = 0; i < 10; i++) pass += chars[Math.floor(Math.random() * chars.length)];
  return pass;
}

function LiveChatTab() {
  const [botToken, setBotToken] = useState('');
  const [groupChatId, setGroupChatId] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [threads, setThreads] = useState<Array<{ id: string; visitorName: string | null; visitorPhone: string | null; status: string; lastMessageAt: string }>>([]);

  useEffect(() => {
    (async () => {
      // Only status comes back. The bot token is encrypted at rest and is
      // never serialized to a browser — the field below is write-only.
      const status = await adminApi.telegram();
      setGroupChatId((status.groupChatId as string) ?? '');
      setThreads([]);
      setLoading(false);
    })();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setMsg(null);
    try {
      await adminApi.updateTelegram({
        // Empty means "leave it alone" rather than "clear it", so reopening the
        // screen and saving does not wipe a token you cannot see.
        botToken: botToken || undefined,
        groupChatId: groupChatId || undefined,
        webhookSecret: webhookSecret || undefined,
      });
      setBotToken('');
      setWebhookSecret('');
      setMsg({ type: 'ok', text: 'Telegram settings saved.' });
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Could not save Telegram settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  const webhookUrl = `${window.location.origin}/api/integrations/telegram/webhook`;

  if (loading) return <Spinner />;

  return (
    <div className="space-y-6">
      {/* Setup guide */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-center gap-2">
          <MessageCircle size={22} className="text-sky-600" />
          <h3 className="text-lg font-semibold text-slate-900">Telegram Live Chat Setup</h3>
        </div>

        <div className="mb-6 rounded-lg bg-sky-50 p-4">
          <h4 className="mb-2 text-sm font-semibold text-sky-900">How it works</h4>
          <ol className="ml-4 list-decimal space-y-1 text-sm text-slate-600">
            <li>Visitors click the chat button on your website and send a message</li>
            <li>The message is forwarded to your Telegram group instantly</li>
            <li>You reply in Telegram using <code className="rounded bg-slate-200 px-1 py-0.5 text-xs">/reply &lt;thread&gt; your answer</code></li>
            <li>The visitor sees your reply in their chat window in real time</li>
          </ol>
        </div>

        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">Step 1: Create a Telegram Bot</label>
            <p className="mb-2 text-sm text-slate-500">
              Open Telegram, search for <code className="rounded bg-slate-100 px-1 py-0.5">@BotFather</code>, send <code className="rounded bg-slate-100 px-1 py-0.5">/newbot</code>, and follow the prompts. Copy the bot token.
            </p>
            <Input
              label="Bot Token"
              type="password"
              value={botToken}
              onChange={(e) => setBotToken(e.target.value)}
              placeholder="123456789:ABCdefGhIJKlmNoPQRsTUVwxyz"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">Step 2: Add the bot to a Telegram group</label>
            <p className="mb-2 text-sm text-slate-500">
              Create a Telegram group, add your bot, and get the group's chat ID. You can find it by forwarding a message from the group to <code className="rounded bg-slate-100 px-1 py-0.5">@userinfobot</code>.
            </p>
            <Input
              label="Group Chat ID"
              value={groupChatId}
              onChange={(e) => setGroupChatId(e.target.value)}
              placeholder="-1001234567890"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">Step 3: Set the webhook</label>
            <p className="mb-2 text-sm text-slate-500">
              Run this command in your terminal to tell Telegram where to send updates:
            </p>
            <div className="flex items-center gap-2 rounded-lg bg-slate-900 p-3">
              <code className="flex-1 overflow-x-auto text-xs text-slate-300">
                curl -s "https://api.telegram.org/bot{botToken || 'TOKEN'}/setWebhook" -d "url={webhookUrl}"
              </code>
            </div>
            <p className="mt-2 text-xs text-slate-400">
              Webhook URL: <code className="rounded bg-slate-100 px-1 py-0.5">{webhookUrl}</code>
            </p>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">Webhook Secret (optional)</label>
            <Input
              type="password"
              value={webhookSecret}
              onChange={(e) => setWebhookSecret(e.target.value)}
              placeholder="Secret to verify webhook requests"
            />
          </div>

          {msg && (
            <div className={`rounded-lg px-4 py-3 text-sm ${msg.type === 'ok' ? 'bg-emerald-50 text-emerald-600' : 'bg-red-50 text-red-600'}`}>
              {msg.text}
            </div>
          )}

          <div className="flex justify-end">
            <Button onClick={handleSave} disabled={saving}>
              <Save size={16} />
              {saving ? 'Saving...' : 'Save Settings'}
            </Button>
          </div>
        </div>
      </div>

      {/* Recent chat threads */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="mb-4 text-lg font-semibold text-slate-900">Recent Chat Threads</h3>
        {threads.length === 0 ? (
          <p className="text-sm text-slate-400">No chat conversations yet.</p>
        ) : (
          <div className="space-y-2">
            {threads.map(t => (
              <div key={t.id} className="flex items-center justify-between rounded-lg border border-slate-100 p-3">
                <div>
                  <p className="text-sm font-medium text-slate-700">{t.visitorName || 'Anonymous'}</p>
                  <p className="text-xs text-slate-400">{t.visitorPhone || 'No phone'} · {new Date(t.lastMessageAt).toLocaleString()}</p>
                </div>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${t.status === 'open' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                  {t.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
