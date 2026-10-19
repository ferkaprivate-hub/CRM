import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  LayoutDashboard, Building2, School, Users, BarChart3, LogOut,
  CheckCircle2, XCircle, Clock, Phone, Briefcase, Eye,
  TrendingUp, UserPlus, AlertCircle, Copy, Check,
  ChevronLeft, ChevronRight, Filter, X, Search,
  MessageCircle, Save, Handshake, UserCog, ShieldCheck, ImagePlus, Trash2,
} from 'lucide-react';
import { adminApi } from '@/api/resources';
import { ApiError } from '@/api/http';
import { useAuth } from '@/lib/auth';
import { Button, Input, Modal, Badge, Spinner, Select } from '@/components/ui';
import { ProfileEditor } from '@/components/ProfileEditor';
import { ChatWidget } from '@/components/ChatWidget';
import { NotificationBell } from '@/components/NotificationBell';
import { CrmTab } from '@/pages/admin/Crm';
import { TeamTab } from '@/pages/admin/Team';
import { PlatformPermissions } from '@/pages/admin/PlatformPermissions';
import { normalizePhone } from '@edu/core';
import type { RegistrationRequest, Organization } from '@/types/database';
import { useI18n } from '@/i18n';
import { Rich } from '@/i18n/Rich';
import { labelOf } from '@/i18n/text';
import { formatDate, formatDateTime, formatNumber, formatWeekday } from '@/lib/format';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { ThemeToggle } from '@/components/ThemeToggle';
import { useCan } from '@/lib/permissions';
import { BrandLogo, LogoImage } from '@/components/BrandLogo';
import { orgLogoUrl } from '@/lib/logo';

type AdminTab = 'overview' | 'requests' | 'organizations' | 'analytics' | 'livechat' | 'crm' | 'team' | 'permissions';

export function AdminDashboard() {
  const { user: profile, signOut } = useAuth();
  const { t } = useI18n();
  // Each tab is a platform permission; the owner holds all of them. The
  // server refuses every route a role lacks regardless — this only keeps
  // people out of tabs that would answer 403.
  const can = useCan();
  const isOwner = Boolean(profile?.grants?.all);
  const visibleTabs: AdminTab[] = (
    [
      ['overview', 'overview.view'],
      ['requests', 'requests.view'],
      ['organizations', 'organizations.view'],
      ['analytics', 'analytics.view'],
      ['livechat', 'liveChat.view'],
      ['crm', 'crm.view'],
      ['team', 'team.view'],
    ] as const
  )
    .filter(([, perm]) => can(perm))
    .map(([key]) => key as AdminTab)
    .concat(isOwner ? ['permissions'] : []);
  const [tab, setTab] = useState<AdminTab>(visibleTabs[0] ?? 'crm');
  const [profileOpen, setProfileOpen] = useState(false);
  const [requests, setRequests] = useState<RegistrationRequest[]>([]);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  type DailyVisits = { day: string; visits: number; uniqueVisitors: number };
  const [visits, setVisits] = useState<DailyVisits[]>([]);
  const [loading, setLoading] = useState(true);
  const [approveModal, setApproveModal] = useState<RegistrationRequest | null>(null);

  // Only what the role's tabs need: asking for the rest would only collect 403s.
  const wantsRequests = can('overview.view', 'requests.view', 'analytics.view');
  const wantsOrganizations = can('overview.view', 'organizations.view');
  const wantsVisits = can('overview.view', 'analytics.view');

  const fetchData = async () => {
    setLoading(true);
    const [reqRes, orgRes, visitRes] = await Promise.all([
      wantsRequests ? adminApi.registrations({ pageSize: 100 }) : Promise.resolve({ items: [] }),
      wantsOrganizations ? adminApi.organizations({ pageSize: 100 }) : Promise.resolve({ items: [] }),
      // Aggregated by the server. The old version pulled 1000 raw rows and
      // grouped them here, which was both slow and wrong past 1000 visits.
      wantsVisits ? adminApi.visits(30) : Promise.resolve([]),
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
            <BrandLogo className="h-9 w-9" />
            <div>
              <h1 className="text-lg font-bold text-slate-900">{t.admin.title}</h1>
              <p className="text-xs text-slate-400">{t.admin.tagline}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <NotificationBell onOpenChat={isOwner ? () => setTab('livechat') : undefined} onNavigate={(link) => { if (link === 'crm') setTab('crm'); }} />
            <LanguageSwitcher />
            <ThemeToggle />
            <button onClick={() => setProfileOpen(true)} className="flex items-center gap-2 rounded-lg p-1 transition hover:bg-slate-100">
              {profile?.avatarUrl ? (
                <img src={profile.avatarUrl} alt="" className="h-8 w-8 rounded-full object-cover" />
              ) : (
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-200 text-sm font-medium text-slate-600">
                  {profile?.fullName?.charAt(0) ?? 'A'}
                </div>
              )}
              <span className="hidden text-sm font-medium text-slate-700 sm:block">{profile?.fullName ?? t.roles.admin}</span>
            </button>
            <Button variant="ghost" size="sm" onClick={signOut}>
              <LogOut size={16} /> {t.admin.signOut}
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {/* Tabs */}
        <div className="mb-6 flex gap-1 overflow-x-auto rounded-xl bg-white p-1.5 shadow-sm">
          {visibleTabs.includes('overview') && <TabButton active={tab === 'overview'} onClick={() => setTab('overview')} icon={<LayoutDashboard size={18} />} label={t.admin.tabs.overview} />}
          {visibleTabs.includes('requests') && <TabButton active={tab === 'requests'} onClick={() => setTab('requests')} icon={<Users size={18} />} label={`${t.admin.tabs.requests}${pendingRequests.length > 0 ? ` (${pendingRequests.length})` : ''}`} />}
          {visibleTabs.includes('organizations') && <TabButton active={tab === 'organizations'} onClick={() => setTab('organizations')} icon={<Building2 size={18} />} label={t.admin.tabs.organizations} />}
          {visibleTabs.includes('analytics') && <TabButton active={tab === 'analytics'} onClick={() => setTab('analytics')} icon={<BarChart3 size={18} />} label={t.admin.tabs.analytics} />}
          {visibleTabs.includes('livechat') && <TabButton active={tab === 'livechat'} onClick={() => setTab('livechat')} icon={<MessageCircle size={18} />} label={t.admin.tabs.liveChat} />}
          {visibleTabs.includes('crm') && <TabButton active={tab === 'crm'} onClick={() => setTab('crm')} icon={<Handshake size={18} />} label={t.admin.tabs.crm} />}
          {visibleTabs.includes('team') && <TabButton active={tab === 'team'} onClick={() => setTab('team')} icon={<UserCog size={18} />} label={t.admin.tabs.team} />}
          {isOwner && <TabButton active={tab === 'permissions'} onClick={() => setTab('permissions')} icon={<ShieldCheck size={18} />} label={t.admin.tabs.permissions} />}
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
              <RequestsTab requests={requests} canDecide={can('requests.approve')} onApprove={(r) => setApproveModal(r)} onReject={handleReject} />
            )}
            {tab === 'organizations' && (
              <OrganizationsTab />
            )}
            {tab === 'analytics' && (
              <AnalyticsTab visits={visits} uniqueVisitors={uniqueVisitors} totalRegistrations={requests.length} />
            )}
            {tab === 'livechat' && visibleTabs.includes('livechat') && (
              <LiveChatTab />
            )}
            {tab === 'crm' && visibleTabs.includes('crm') && <CrmTab />}
            {tab === 'team' && visibleTabs.includes('team') && <TeamTab />}
            {tab === 'permissions' && isOwner && <PlatformPermissions />}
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

      {isOwner && <ChatWidget />}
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
  const { t } = useI18n();
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={<Clock size={24} className="text-amber-600" />} label={t.admin.pendingRequests} value={pendingCount} color="bg-amber-50" />
        <StatCard icon={<CheckCircle2 size={24} className="text-emerald-600" />} label={t.admin.approved} value={approvedCount} color="bg-emerald-50" />
        <StatCard icon={<Building2 size={24} className="text-sky-600" />} label={t.admin.organizations} value={orgCount} color="bg-sky-50" />
        <StatCard icon={<TrendingUp size={24} className="text-violet-600" />} label={t.admin.totalVisits} value={visitCount} color="bg-violet-50" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard icon={<Building2 size={24} className="text-sky-600" />} label={t.admin.courseCenters} value={courseCenterCount} color="bg-sky-50" />
        <StatCard icon={<School size={24} className="text-emerald-600" />} label={t.admin.privateSchools} value={privateSchoolCount} color="bg-emerald-50" />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="mb-4 text-lg font-semibold text-slate-900">{t.admin.recentRequests}</h3>
        {recentRequests.length === 0 ? (
          <p className="text-sm text-slate-400">{t.admin.noRequestsYet}</p>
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

function RequestsTab({ requests, canDecide, onApprove, onReject }: {
  /** Approve and reject are one permission; without it the list is read-only. */
  canDecide: boolean;
  requests: RegistrationRequest[];
  onApprove: (r: RegistrationRequest) => void;
  onReject: (id: string) => Promise<void>;
}) {
  const { t } = useI18n();
  if (requests.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-12 text-center shadow-sm">
        <Users size={32} className="mx-auto mb-3 text-slate-300" />
        <h3 className="text-base font-semibold text-slate-900">{t.admin.noRequestsTitle}</h3>
        <p className="mt-1 text-sm text-slate-500">{t.admin.noRequestsBody}</p>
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
                  {t.orgTypes[req.orgType]} · {t.admin.submitted(formatDate(req.createdAt))}
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              {req.status === 'pending' && (
                <>
                  {canDecide && (
                    <Button size="sm" onClick={() => onApprove(req)}>
                      <CheckCircle2 size={16} /> {t.admin.approve}
                    </Button>
                  )}
                  {canDecide && (
                    <Button variant="danger" size="sm" onClick={() => onReject(req.id)}>
                      <XCircle size={16} /> {t.admin.reject}
                    </Button>
                  )}
                </>
              )}
              {req.status === 'approved' && req.phone && (
                <div className="flex items-center gap-2 text-sm text-emerald-600">
                  <CheckCircle2 size={16} />
                  {t.admin.approvedWith(req.phone)}
                </div>
              )}
              {req.status === 'rejected' && (
                <div className="flex items-center gap-2 text-sm text-rose-600">
                  <XCircle size={16} /> {t.admin.rejected}
                </div>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * One organization. Its logo is set here, by the platform: the organization's
 * panel shows it in place of EduWay's, and shows EduWay's while there is none.
 */
function OrganizationCard({ org, canEditLogo, onChange }: {
  org: Organization;
  canEditLogo: boolean;
  onChange: (org: Organization) => void;
}) {
  const { t } = useI18n();
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const logoSrc = orgLogoUrl(`/admin/organizations/${org.id}/logo`, org.logoUpdatedAt);

  const save = async (work: () => Promise<Organization>) => {
    setBusy(true);
    setError(null);
    try {
      onChange(await work());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.admin.logo.failed);
    } finally {
      setBusy(false);
    }
  };

  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // so choosing the same file again still counts
    if (file) void save(() => adminApi.uploadOrganizationLogo(org.id, file));
  };

  const remove = () => {
    if (window.confirm(t.admin.logo.confirmRemove(org.name))) void save(() => adminApi.removeOrganizationLogo(org.id));
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between">
        {logoSrc ? (
          <LogoImage src={logoSrc} className="h-12 w-12" />
        ) : (
          <div className={`flex h-12 w-12 items-center justify-center rounded-xl ${org.type === 'course_center' ? 'bg-sky-50 text-sky-600' : 'bg-emerald-50 text-emerald-600'}`}>
            {org.type === 'course_center' ? <Building2 size={24} /> : <School size={24} />}
          </div>
        )}
        <Badge status={org.status} />
      </div>
      <h3 className="mt-3 font-semibold text-slate-900">{org.name}</h3>
      <p className="mt-0.5 text-sm text-slate-500">
        {t.orgTypes[org.type]}
      </p>
      {org.phone && <p className="mt-2 flex items-center gap-1 text-xs text-slate-400"><Phone size={12} /> {org.phone}</p>}
      <p className="mt-2 text-xs text-slate-400">{t.admin.created(formatDate(org.createdAt))}</p>
      {canEditLogo && (
        <div className="mt-4 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => fileInput.current?.click()}>
              <ImagePlus size={14} /> {org.logoUpdatedAt ? t.admin.logo.change : t.admin.logo.upload}
            </Button>
            {org.logoUpdatedAt && (
              <Button variant="ghost" size="sm" disabled={busy} onClick={remove}>
                <Trash2 size={14} /> {t.admin.logo.remove}
              </Button>
            )}
          </div>
          <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={pick} />
          <p className="mt-2 text-xs text-slate-400">{t.admin.logo.hint}</p>
          {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
        </div>
      )}
    </div>
  );
}

function OrganizationsTab() {
  const { t } = useI18n();
  const can = useCan();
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
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(timer);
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
          <Filter size={16} /> {t.admin.filters}
        </div>
        <div className="flex-1 sm:max-w-xs">
          <label className="mb-1.5 block text-sm font-medium text-slate-700">{t.admin.searchByName}</label>
          <div className="relative">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder={t.admin.searchPlaceholder}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 transition focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
            />
          </div>
        </div>
        <div className="flex-1 sm:max-w-xs">
          <Select
            label={t.admin.orgType}
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | 'course_center' | 'private_school')}
          >
            <option value="all">{t.admin.allTypes}</option>
            <option value="course_center">{t.admin.courseCenters}</option>
            <option value="private_school">{t.admin.privateSchools}</option>
          </Select>
        </div>
        <div className="flex-1 sm:max-w-[12rem]">
          <Input
            label={t.admin.fromDate}
            type="date"
            value={fromDate}
            max={toDate || undefined}
            onChange={(e) => setFromDate(e.target.value)}
          />
        </div>
        <div className="flex-1 sm:max-w-[12rem]">
          <Input
            label={t.admin.toDate}
            type="date"
            value={toDate}
            min={fromDate || undefined}
            onChange={(e) => setToDate(e.target.value)}
          />
        </div>
        {(fromDate || toDate || search) && (
          <Button variant="secondary" size="md" onClick={() => { setFromDate(''); setToDate(''); setSearch(''); }}>
            <X size={16} /> {t.admin.clearFilters}
          </Button>
        )}
        <div className="flex-1 sm:max-w-[8rem]">
          <Select
            label={t.admin.perPage}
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
          {loading ? t.common.loading : (
            <Rich
              template={t.admin.showing}
              values={{
                range: <span className="font-medium text-slate-700">{rangeStart}–{rangeEnd}</span>,
                total: <span className="font-medium text-slate-700">{formatNumber(total)}</span>,
              }}
            />
          )}
        </p>
        {total > 0 && (
          <p className="text-sm text-slate-400">{t.common.pageOf(page + 1, totalPages)}</p>
        )}
      </div>

      {/* Grid */}
      {loading ? (
        <Spinner />
      ) : orgs.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center shadow-sm">
          <Building2 size={32} className="mx-auto mb-3 text-slate-300" />
          <h3 className="text-base font-semibold text-slate-900">{t.admin.noOrgsTitle}</h3>
          <p className="mt-1 text-sm text-slate-500">{t.admin.noOrgsBody}</p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {orgs.map((org) => (
            <OrganizationCard
              key={org.id}
              org={org}
              canEditLogo={can('organizations.update')}
              onChange={(next) => setOrgs((list) => list.map((o) => (o.id === next.id ? { ...o, ...next } : o)))}
            />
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
            <ChevronLeft size={16} /> {t.common.previous}
          </Button>
          <span className="text-sm text-slate-500">{t.common.pageOf(page + 1, totalPages)}</span>
          <Button
            variant="secondary"
            size="sm"
            disabled={page >= totalPages - 1}
            onClick={() => setPage(page + 1)}
          >
            {t.common.next} <ChevronRight size={16} />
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
  const { t } = useI18n();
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
        <StatCard icon={<Eye size={24} className="text-sky-600" />} label={t.admin.totalPageVisits} value={totalVisits} color="bg-sky-50" />
        <StatCard icon={<Users size={24} className="text-violet-600" />} label={t.admin.uniqueVisitors} value={uniqueVisitors} color="bg-violet-50" />
        <StatCard icon={<UserPlus size={24} className="text-emerald-600" />} label={t.admin.registrations} value={totalRegistrations} color="bg-emerald-50" />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="mb-4 text-lg font-semibold text-slate-900">{t.admin.visitsLast7}</h3>
        <div className="flex items-end justify-between gap-2" style={{ height: '200px' }}>
          {dailyVisits.map((count, i) => (
            <div key={i} className="flex flex-1 flex-col items-center gap-2">
              <div className="flex w-full flex-1 items-end">
                <div
                  className="w-full rounded-t-md bg-sky-500 transition-all"
                  style={{ height: `${(count / maxDaily) * 100}%`, minHeight: count > 0 ? '4px' : '0' }}
                  title={t.admin.visitsCount(count)}
                />
              </div>
              <span className="text-xs text-slate-400">
                {formatWeekday(recent[i].day)}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="mb-4 text-lg font-semibold text-slate-900">{t.admin.conversionRate}</h3>
        <div className="flex items-center gap-4">
          <div className="flex h-20 w-20 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
            <span className="text-xl font-bold">{conversionRate}%</span>
          </div>
          <p className="text-sm text-slate-500">
            {t.admin.conversionLine(totalRegistrations, totalVisits)}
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
  const { t } = useI18n();
  // The server generates the password and returns it once; the client no
  // longer invents one, and it is never stored anywhere.
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [smsStatus, setSmsStatus] = useState<'sent' | 'skipped' | 'failed' | null>(null);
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
      setError(err instanceof ApiError ? err.message : t.admin.approveFailed);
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
    <Modal open onClose={onClose} title={t.admin.approveTitle(request.orgName)} size="sm">
      {success ? (
        <div className="text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100">
            <CheckCircle2 size={36} className="text-emerald-600" />
          </div>
          <h3 className="text-lg font-bold text-slate-900">{t.admin.accountCreated}</h3>
          <p className="mt-2 text-sm text-slate-500">{smsStatus ? t.admin.smsStatus[smsStatus] : null}</p>
          <div className="mt-4 rounded-lg bg-slate-50 p-4 text-left text-sm">
            <p className="font-medium text-slate-700">{t.admin.credentials}</p>
            <p className="mt-1 text-slate-600">{t.admin.credPhone(loginPhone)}</p>
            <p className="text-slate-600">{t.admin.credPassword(password)}</p>
            <button onClick={copyCreds} className="mt-2 flex items-center gap-1 text-xs text-sky-600 hover:text-sky-700">
              {copied ? <Check size={12} /> : <Copy size={12} />}
              {copied ? t.admin.copied : t.admin.copyCredentials}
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
            <span className="font-medium text-sky-700">{t.admin.loginPhone} </span>
            <span className="text-slate-700">{loginPhone}</span>
            <p className="mt-0.5 text-xs text-slate-500">{t.admin.loginPhoneHint}</p>
          </div>
          <p className="text-xs text-slate-500">
            {t.admin.passwordNote}
          </p>
          <div className="flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">
            <AlertCircle size={14} />
            {t.admin.smsNote(loginPhone)}
          </div>
          {error && (
            <div className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600">{error}</div>
          )}
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose} className="flex-1">{t.common.cancel}</Button>
            <Button onClick={handleApprove} disabled={loading} className="flex-1">
              {loading ? t.admin.creating : t.admin.createAndSend}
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
  const can = useCan();
  const { t } = useI18n();
  const [botToken, setBotToken] = useState('');
  const [groupChatId, setGroupChatId] = useState('');
  const [leadsChatId, setLeadsChatId] = useState('');
  const [testing, setTesting] = useState<'support' | 'leads' | null>(null);
  const [testResult, setTestResult] = useState<{ target: 'support' | 'leads'; ok: boolean; text: string } | null>(null);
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
      setLeadsChatId((status.leadsChatId as string) ?? '');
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
        groupChatId: groupChatId.trim() || undefined,
        leadsChatId: leadsChatId.trim() || undefined,
        webhookSecret: webhookSecret || undefined,
      });
      setBotToken('');
      setWebhookSecret('');
      setMsg({ type: 'ok', text: t.admin.telegramSaved });
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof ApiError ? err.message : t.admin.telegramFailed,
      });
    } finally {
      setSaving(false);
    }
  };

  const webhookUrl = `${window.location.origin}/api/integrations/telegram/webhook`;

  // Tests what is saved, not what is typed — so save first, then test.
  const runTest = async (target: 'support' | 'leads') => {
    setTesting(target);
    setTestResult(null);
    try {
      const r = await adminApi.testTelegram(target);
      setTestResult({ target, ok: r.ok, text: r.ok ? t.admin.testSent : t.admin.testFailed(r.description ?? '') });
    } catch (err) {
      setTestResult({ target, ok: false, text: err instanceof ApiError ? err.message : t.admin.testFailed('') });
    } finally {
      setTesting(null);
    }
  };

  const testRow = (target: 'support' | 'leads') => (
    <div className="mt-2 flex flex-wrap items-center gap-3">
      {can('liveChat.update') && (
        <Button type="button" variant="secondary" size="sm" disabled={testing !== null} onClick={() => runTest(target)}>
          {testing === target ? t.common.saving : t.admin.sendTest}
        </Button>
      )}
      {testResult?.target === target && (
        <span className={`text-sm ${testResult.ok ? 'text-emerald-600' : 'text-red-600'}`}>{testResult.text}</span>
      )}
    </div>
  );

  if (loading) return <Spinner />;

  return (
    <div className="space-y-6">
      {/* Setup guide */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-center gap-2">
          <MessageCircle size={22} className="text-sky-600" />
          <h3 className="text-lg font-semibold text-slate-900">{t.admin.telegramTitle}</h3>
        </div>

        <div className="mb-6 rounded-lg bg-sky-50 p-4">
          <h4 className="mb-2 text-sm font-semibold text-sky-900">{t.admin.howItWorks}</h4>
          <ol className="ml-4 list-decimal space-y-1 text-sm text-slate-600">
            <li>{t.admin.how1}</li>
            <li>{t.admin.how2}</li>
            <li><Rich template={t.admin.how3} values={{ command: <code className="rounded bg-slate-200 px-1 py-0.5 text-xs">/reply &lt;thread&gt; …</code> }} /></li>
            <li>{t.admin.how4}</li>
          </ol>
        </div>

        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">{t.admin.step1}</label>
            <p className="mb-2 text-sm text-slate-500">
              <Rich
                template={t.admin.step1Body}
                values={{
                  botfather: <code className="rounded bg-slate-100 px-1 py-0.5">@BotFather</code>,
                  newbot: <code className="rounded bg-slate-100 px-1 py-0.5">/newbot</code>,
                }}
              />
            </p>
            <Input
              label={t.admin.botToken}
              type="password"
              value={botToken}
              onChange={(e) => setBotToken(e.target.value)}
              placeholder="123456789:ABCdefGhIJKlmNoPQRsTUVwxyz"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">{t.admin.step2}</label>
            <p className="mb-2 text-sm text-slate-500">
              <Rich
                template={t.admin.step2Body}
                values={{ userinfobot: <code className="rounded bg-slate-100 px-1 py-0.5">@userinfobot</code> }}
              />
            </p>
            <Input
              label={t.admin.groupChatId}
              value={groupChatId}
              onChange={(e) => setGroupChatId(e.target.value)}
              placeholder="-1001234567890"
            />
            {testRow('support')}
          </div>

          <div>
            <Input
              label={t.admin.leadsChatId}
              value={leadsChatId}
              onChange={(e) => setLeadsChatId(e.target.value)}
              placeholder="-1001234567890"
            />
            <p className="mt-1 text-xs text-slate-400">{t.admin.leadsChatIdHint}</p>
            {testRow('leads')}
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">{t.admin.step3}</label>
            <p className="mb-2 text-sm text-slate-500">
              {t.admin.step3Body}
            </p>
            <div className="flex items-center gap-2 rounded-lg bg-slate-900 p-3">
              <code className="flex-1 overflow-x-auto text-xs text-slate-300">
                curl -s "https://api.telegram.org/bot{botToken || 'TOKEN'}/setWebhook" -d "url={webhookUrl}"
              </code>
            </div>
            <p className="mt-2 text-xs text-slate-400">
              {t.admin.webhookUrl} <code className="rounded bg-slate-100 px-1 py-0.5">{webhookUrl}</code>
            </p>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">{t.admin.webhookSecret}</label>
            <Input
              type="password"
              value={webhookSecret}
              onChange={(e) => setWebhookSecret(e.target.value)}
              placeholder={t.admin.webhookSecretPlaceholder}
            />
          </div>

          {msg && (
            <div className={`rounded-lg px-4 py-3 text-sm ${msg.type === 'ok' ? 'bg-emerald-50 text-emerald-600' : 'bg-red-50 text-red-600'}`}>
              {msg.text}
            </div>
          )}

          <div className="flex justify-end">
            {can('liveChat.update') && (
              <Button onClick={handleSave} disabled={saving}>
                <Save size={16} />
                {saving ? t.common.saving : t.admin.saveSettings}
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Recent chat threads */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="mb-4 text-lg font-semibold text-slate-900">{t.admin.recentThreads}</h3>
        {threads.length === 0 ? (
          <p className="text-sm text-slate-400">{t.admin.noThreads}</p>
        ) : (
          <div className="space-y-2">
            {threads.map((thread) => (
              <div key={thread.id} className="flex items-center justify-between rounded-lg border border-slate-100 p-3">
                <div>
                  <p className="text-sm font-medium text-slate-700">{thread.visitorName || t.admin.anonymous}</p>
                  <p className="text-xs text-slate-400">{thread.visitorPhone || t.admin.noPhone} · {formatDateTime(thread.lastMessageAt)}</p>
                </div>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${thread.status === 'open' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                  {labelOf(t.status, thread.status)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
