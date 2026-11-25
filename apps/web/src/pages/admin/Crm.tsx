import { useMemo, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Building2, Check, Copy, Link2, MessageSquare, Pencil, Plus, Search, Trash2, Users } from 'lucide-react';
import {
  LEAD_SOURCES,
  LEAD_STATUS_COLORS,
  ORG_TYPES,
  type CreateOrganizationFromLeadResult,
  type Language,
  type LeadCampaignDto,
  type LeadDto,
  type LeadSource,
  type LeadStatusColor,
  type LeadStatusDto,
  type OrgType,
} from '@edu/contracts';
import { crmApi } from '@/api/resources';
import { ApiError } from '@/api/http';
import { Button, EmptyState, Input, Modal, Select, Spinner, Textarea } from '@/components/ui';
import { useDebouncedValue, useLead, useLeadCampaigns, useLeads, useLeadStatuses, useRefresh, useTeam } from '@/queries/hooks';
import { CRM_KEYS } from '@/queries/keys';
import { formatDateTime } from '@/lib/format';
import { useI18n } from '@/i18n';
import { useCan } from '@/lib/permissions';
import { useAuth } from '@/lib/auth';
import { labelOf } from '@/i18n/text';
import { LANGUAGE_OPTIONS } from '@/i18n/language';
import { CredentialsModal, type Credentials } from '@/components/CredentialsModal';
import { ask, notify, showCopy } from '@/lib/feedback';

type Sub = 'leads' | 'statuses' | 'campaigns';

/** Static class names, so Tailwind sees every one of them. */
const TONE: Record<LeadStatusColor, string> = {
  slate: 'bg-slate-100 text-slate-700',
  sky: 'bg-sky-50 text-sky-700',
  amber: 'bg-amber-50 text-amber-700',
  violet: 'bg-violet-50 text-violet-700',
  emerald: 'bg-emerald-50 text-emerald-700',
  rose: 'bg-rose-50 text-rose-700',
};
const DOT: Record<LeadStatusColor, string> = {
  slate: 'bg-slate-400',
  sky: 'bg-sky-500',
  amber: 'bg-amber-500',
  violet: 'bg-violet-500',
  emerald: 'bg-emerald-500',
  rose: 'bg-rose-500',
};

function StatusPill({ color, name }: { color: LeadStatusColor; name: string }) {
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${TONE[color]}`}>{name}</span>;
}

function fail(err: unknown, fallback: string) {
  notify.error(err instanceof ApiError ? err.message : fallback);
}

/**
 * The platform CRM. The owner shapes it (statuses, campaigns, who gets what);
 * a member sees the leads handed to them and writes comments on them. The
 * server enforces all of that — hiding a tab here is only tidiness.
 */
export function CrmTab() {
  const { t } = useI18n();
  const can = useCan();
  const [sub, setSub] = useState<Sub>('leads');
  const subs: Sub[] = [
    'leads',
    ...(can('crm.statuses') ? (['statuses'] as const) : []),
    ...(can('crm.campaigns') ? (['campaigns'] as const) : []),
  ];

  return (
    <div>
      <div className="mb-5">
        <h2 className="text-xl font-bold text-slate-900">{t.crm.title}</h2>
        <p className="text-sm text-slate-500">{t.crm.subtitle}</p>
      </div>

      {subs.length > 1 && (
        <div className="mb-5 flex gap-1 rounded-lg border border-slate-200 bg-white p-1 sm:w-fit">
          {subs.map((key) => (
            <button
              key={key}
              onClick={() => setSub(key)}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
                sub === key ? 'bg-sky-50 text-sky-700' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              {t.crm.tabs[key]}
            </button>
          ))}
        </div>
      )}

      {sub === 'leads' && <LeadsView />}
      {sub === 'statuses' && can('crm.statuses') && <StatusesView />}
      {sub === 'campaigns' && can('crm.campaigns') && <CampaignsView />}
    </div>
  );
}

// ── Leads ─────────────────────────────────────────────────────────────────

function LeadsView() {
  const { t } = useI18n();
  const can = useCan();
  // "See everyone's leads" is what makes the assignee and campaign filters mean
  // anything; without it the server returns only the caller's own.
  const isOwner = can('crm.viewAll');
  const { data: statuses } = useLeadStatuses();
  const { data: campaigns } = useLeadCampaigns(isOwner);
  const { data: team } = useTeam(isOwner);

  const [statusId, setStatusId] = useState('');
  const [assignee, setAssignee] = useState('');
  const [campaignId, setCampaignId] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const term = useDebouncedValue(search.trim());

  const params: Record<string, unknown> = { page, pageSize: 25 };
  if (statusId) params.statusId = statusId;
  if (campaignId) params.campaignId = campaignId;
  if (term) params.search = term;
  if (isOwner && assignee === 'none') params.assignee = 'none';
  else if (isOwner && assignee) params.assigneeId = assignee;

  const { data, isLoading, isError } = useLeads(params);
  const rows = data?.items ?? [];
  const totalPages = data ? Math.max(1, Math.ceil(data.total / (data.pageSize || 25))) : 1;

  const reset = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(1);
  };

  return (
    <div>
      {/* A tally per status doubles as the quickest filter. */}
      {statuses && (
        <div className="mb-4 flex flex-wrap gap-2">
          {statuses.map((s) => (
            <button
              key={s.id}
              onClick={() => reset(setStatusId)(statusId === s.id ? '' : s.id)}
              className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition ${
                statusId === s.id ? 'border-sky-400 bg-sky-50' : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${DOT[s.color]}`} />
              <span className="text-slate-600">{s.name}</span>
              <span className="font-semibold text-slate-900">{s.leadCount}</span>
            </button>
          ))}
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[14rem] flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => reset(setSearch)(e.target.value)}
            placeholder={t.crm.leads.search}
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
          />
        </div>
        {isOwner && (
          <>
            <Select value={assignee} onChange={(e) => reset(setAssignee)(e.target.value)}>
              <option value="">{t.crm.leads.allAssignees}</option>
              <option value="none">{t.crm.leads.unassigned}</option>
              {(team ?? []).map((m) => (
                <option key={m.id} value={m.id}>{m.fullName}</option>
              ))}
            </Select>
            <Select value={campaignId} onChange={(e) => reset(setCampaignId)(e.target.value)}>
              <option value="">{t.crm.leads.allCampaigns}</option>
              {(campaigns ?? []).map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
          </>
        )}
      </div>

      {isLoading ? (
        <Spinner />
      ) : isError ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{t.crm.leads.loadFailed}</p>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<Users size={40} />}
          title={t.crm.leads.emptyTitle}
          description={isOwner ? t.crm.leads.emptyBody : t.crm.leads.emptyMemberBody}
        />
      ) : (
        <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {rows.map((lead) => (
            <LeadRow key={lead.id} lead={lead} onOpen={() => setOpenId(lead.id)} />
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-3 text-sm">
          <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            {t.crm.leads.pagePrev}
          </Button>
          <span className="text-slate-500">{page} / {totalPages}</span>
          <Button variant="secondary" size="sm" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>
            {t.crm.leads.pageNext}
          </Button>
        </div>
      )}

      <LeadModal id={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}

function LeadRow({ lead, onOpen }: { lead: LeadDto; onOpen: () => void }) {
  const { t } = useI18n();
  return (
    <button onClick={onOpen} className="flex w-full flex-wrap items-start gap-3 px-4 py-3 text-left transition hover:bg-slate-50">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-slate-900">
          {lead.name} <span className="font-normal text-slate-500">· {lead.position}</span>
        </p>
        <p className="mt-0.5 line-clamp-2 text-sm text-slate-500">{lead.message}</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
          <span>{t.orgTypes[lead.orgType]}</span>
          <span>{lead.phone}</span>
          {lead.campaignName && <span className="text-sky-700">{lead.campaignName}</span>}
          {lead.organizationName && (
            <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
              <Building2 size={12} /> {lead.organizationName}
            </span>
          )}
          <span>{t.crm.leads.received(formatDateTime(lead.createdAt))}</span>
          {lead.commentCount > 0 && (
            <span className="inline-flex items-center gap-1">
              <MessageSquare size={12} /> {lead.commentCount}
            </span>
          )}
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1.5">
        <StatusPill color={lead.statusColor} name={lead.statusName} />
        <span className="text-xs text-slate-500">{lead.assigneeName ?? t.crm.leads.unassigned}</span>
      </div>
    </button>
  );
}

function LeadModal({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { t } = useI18n();
  const can = useCan();
  const isOwner = can('crm.assign');
  const refresh = useRefresh(CRM_KEYS);
  const { data: lead } = useLead(id);
  const { data: statuses } = useLeadStatuses();
  const { data: team } = useTeam(isOwner);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  // Turning a lead into an organization is the platform owner's alone, not a
  // permission any role can hold; the server enforces the same.
  const { user } = useAuth();
  const isPlatformOwner = Boolean(user?.grants.all);
  const [creating, setCreating] = useState(false);
  const [issued, setIssued] = useState<{ credentials: Credentials; note: string } | null>(null);

  const created = async (result: CreateOrganizationFromLeadResult, directorName: string) => {
    setCreating(false);
    setIssued({
      credentials: { name: directorName, phone: result.login, password: result.tempPassword },
      note: labelOf(t.admin.smsStatus, result.sms.status),
    });
    await refresh();
  };

  const patch = async (body: { statusId?: string; assigneeId?: string | null }) => {
    if (!id) return;
    try {
      await crmApi.updateLead(id, body);
      await refresh();
    } catch (err) {
      fail(err, t.crm.detail.saveFailed);
    }
  };

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!id || !comment.trim() || busy) return;
    setBusy(true);
    try {
      await crmApi.comment(id, comment.trim());
      setComment('');
      await refresh();
    } catch (err) {
      fail(err, t.crm.detail.saveFailed);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!id || !lead || !(await ask({ message: t.crm.detail.confirmDelete(lead.name), action: 'delete' }))) return;
    try {
      await crmApi.removeLead(id);
      await refresh();
      onClose();
    } catch (err) {
      fail(err, t.crm.detail.saveFailed);
    }
  };

  return (
    <>
    <Modal open={Boolean(id)} onClose={onClose} title={lead ? lead.name : t.crm.detail.title} size="lg">
      {!lead ? (
        <Spinner />
      ) : (
        <div className="space-y-5">
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <Fact label={t.crm.detail.position} value={lead.position} />
            <Fact label={t.crm.detail.phone} value={<a className="text-sky-700 hover:underline" href={`tel:${lead.phone}`}>{lead.phone}</a>} />
            <Fact label={t.crm.detail.campaign} value={lead.campaignName ?? t.crm.leads.noCampaign} />
            <Fact label={t.leadForm.orgType} value={t.orgTypes[lead.orgType]} />
          </dl>
          <p className="text-xs text-slate-400">{t.crm.leads.received(formatDateTime(lead.createdAt))}</p>

          {lead.organizationId ? (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800">
              <Building2 size={16} /> {t.crm.org.created(lead.organizationName ?? '')}
            </div>
          ) : (
            isPlatformOwner && (
              <div className="flex justify-end">
                <Button size="sm" onClick={() => setCreating(true)}>
                  <Building2 size={15} /> {t.crm.org.create}
                </Button>
              </div>
            )
          )}

          <div>
            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-400">{t.crm.detail.message}</p>
            <p className="whitespace-pre-wrap rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-800">{lead.message}</p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Select label={t.crm.detail.status} value={lead.statusId} disabled={!can('crm.update')} onChange={(e) => patch({ statusId: e.target.value })}>
              {(statuses ?? []).map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </Select>
            {isOwner ? (
              <Select
                label={t.crm.detail.assignee}
                value={lead.assigneeId ?? ''}
                onChange={(e) => patch({ assigneeId: e.target.value || null })}
              >
                <option value="">{t.crm.detail.nobody}</option>
                {(team ?? [])
                  .filter((m) => m.status === 'active' || m.id === lead.assigneeId)
                  .map((m) => (
                    <option key={m.id} value={m.id}>{m.fullName}</option>
                  ))}
              </Select>
            ) : (
              <Fact label={t.crm.detail.assignee} value={lead.assigneeName ?? t.crm.detail.nobody} />
            )}
          </div>

          <div>
            <h3 className="mb-2 text-sm font-semibold text-slate-900">{t.crm.detail.commentsTitle}</h3>
            {lead.comments.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-300 px-3 py-4 text-center text-sm text-slate-400">
                {t.crm.detail.noComments}
              </p>
            ) : (
              <ul className="space-y-2">
                {lead.comments.map((c) => (
                  <li key={c.id} className="rounded-lg border border-slate-200 px-3 py-2">
                    <p className="text-xs text-slate-500">
                      <span className="font-medium text-slate-700">{c.authorName}</span> · {formatDateTime(c.createdAt)}
                    </p>
                    <p className="mt-0.5 whitespace-pre-wrap text-sm text-slate-800">{c.body}</p>
                  </li>
                ))}
              </ul>
            )}

            {can('crm.comment', 'crm.delete') && (
            <form onSubmit={send} className="mt-3 space-y-2">
              {can('crm.comment') && (
              <Textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder={t.crm.detail.commentPlaceholder}
                rows={3}
                maxLength={2000}
              />
              )}
              <div className="flex items-center justify-between">
                {can('crm.comment') ? (
                  <Button type="submit" size="sm" disabled={busy || !comment.trim()}>
                    {t.crm.detail.addComment}
                  </Button>
                ) : (
                  <span />
                )}
                {can('crm.delete') && (
                  <button type="button" onClick={remove} className="flex items-center gap-1 text-sm text-rose-600 hover:text-rose-700">
                    <Trash2 size={14} /> {t.crm.detail.delete}
                  </button>
                )}
              </div>
            </form>
            )}
          </div>
        </div>
      )}
    </Modal>
    {creating && lead && <CreateOrganizationModal lead={lead} onClose={() => setCreating(false)} onCreated={created} />}
    <CredentialsModal credentials={issued?.credentials ?? null} note={issued?.note} onClose={() => setIssued(null)} />
    </>
  );
}

/**
 * The owner turns a lead into a customer: the registration form's questions,
 * prefilled from the lead and editable. Mounted afresh each time it opens, so
 * it always starts from the lead as it is now.
 */
function CreateOrganizationModal({ lead, onClose, onCreated }: {
  lead: LeadDto;
  onClose: () => void;
  onCreated: (result: CreateOrganizationFromLeadResult, directorName: string) => void;
}) {
  const { t } = useI18n();
  const [orgName, setOrgName] = useState('');
  const [orgType, setOrgType] = useState<OrgType>(lead.orgType);
  const [fullName, setFullName] = useState(lead.name);
  const [position, setPosition] = useState(lead.position);
  const [phone, setPhone] = useState(lead.phone);
  const [language, setLanguage] = useState<Language>('uz');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await crmApi.createOrganization(lead.id, {
        orgName: orgName.trim(),
        orgType,
        fullName: fullName.trim(),
        position: position.trim(),
        phone,
        language,
      });
      onCreated(result, fullName.trim());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.crm.org.failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={t.crm.org.title}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-600">{t.crm.org.intro}</p>
        <Input label={t.crm.org.orgName} value={orgName} onChange={(e) => setOrgName(e.target.value)} required minLength={2} maxLength={200} autoFocus />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label={t.crm.org.orgType} value={orgType} onChange={(e) => setOrgType(e.target.value as OrgType)}>
            {ORG_TYPES.map((type) => (
              <option key={type} value={type}>{t.orgTypes[type]}</option>
            ))}
          </Select>
          <Select label={t.crm.org.language} value={language} onChange={(e) => setLanguage(e.target.value as Language)}>
            {LANGUAGE_OPTIONS.map((l) => (
              <option key={l.code} value={l.code}>{l.label}</option>
            ))}
          </Select>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label={t.crm.org.director} value={fullName} onChange={(e) => setFullName(e.target.value)} required minLength={2} maxLength={200} />
          <Input label={t.crm.org.position} value={position} onChange={(e) => setPosition(e.target.value)} maxLength={100} />
        </div>
        <Input label={t.crm.org.phone} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} required />
        {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>{t.common.cancel}</Button>
          <Button type="submit" disabled={busy || orgName.trim().length < 2}>
            <Building2 size={15} /> {t.crm.org.submit}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className="mt-0.5 text-slate-800">{value}</dd>
    </div>
  );
}

// ── Statuses ──────────────────────────────────────────────────────────────

function StatusesView() {
  const { t } = useI18n();
  const refresh = useRefresh(CRM_KEYS);
  const { data: statuses, isLoading } = useLeadStatuses();
  const [editing, setEditing] = useState<LeadStatusDto | 'new' | null>(null);

  const move = async (index: number, delta: -1 | 1) => {
    const list = [...(statuses ?? [])];
    const target = index + delta;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    try {
      await crmApi.reorderStatuses(list.map((s) => s.id));
      await refresh();
    } catch (err) {
      fail(err, t.crm.detail.saveFailed);
    }
  };

  const remove = async (s: LeadStatusDto) => {
    if (!(await ask({ message: t.crm.statuses.confirmDelete(s.name), action: 'delete' }))) return;
    try {
      await crmApi.removeStatus(s.id);
      await refresh();
    } catch (err) {
      // The server explains why, e.g. leads still use it.
      fail(err, t.crm.detail.saveFailed);
    }
  };

  const makeDefault = async (s: LeadStatusDto) => {
    try {
      await crmApi.updateStatus(s.id, { isDefault: true });
      await refresh();
    } catch (err) {
      fail(err, t.crm.detail.saveFailed);
    }
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold text-slate-900">{t.crm.statuses.heading}</h3>
          <p className="text-sm text-slate-500">{t.crm.statuses.intro}</p>
        </div>
        <Button onClick={() => setEditing('new')}>
          <Plus size={18} /> {t.crm.statuses.add}
        </Button>
      </div>

      {isLoading ? (
        <Spinner />
      ) : (
        <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {(statuses ?? []).map((s, i, all) => (
            <div key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="flex flex-col">
                <button disabled={i === 0} onClick={() => move(i, -1)} title={t.crm.statuses.moveUp} className="text-slate-400 hover:text-slate-700 disabled:opacity-30">
                  <ArrowUp size={14} />
                </button>
                <button disabled={i === all.length - 1} onClick={() => move(i, 1)} title={t.crm.statuses.moveDown} className="text-slate-400 hover:text-slate-700 disabled:opacity-30">
                  <ArrowDown size={14} />
                </button>
              </div>
              <StatusPill color={s.color} name={s.name} />
              {s.isDefault && (
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">{t.crm.statuses.defaultBadge}</span>
              )}
              <span className="text-xs text-slate-500">{t.crm.statuses.leadCount(s.leadCount)}</span>
              <div className="ml-auto flex items-center gap-1">
                {!s.isDefault && (
                  <button onClick={() => makeDefault(s)} className="rounded-lg px-2 py-1 text-xs font-medium text-sky-700 hover:bg-sky-50">
                    {t.crm.statuses.makeDefault}
                  </button>
                )}
                <button onClick={() => setEditing(s)} title={t.crm.statuses.edit} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-sky-600">
                  <Pencil size={15} />
                </button>
                <button onClick={() => remove(s)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-rose-600">
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <StatusModal editing={editing} onClose={() => setEditing(null)} onSaved={refresh} />
    </div>
  );
}

function StatusModal({
  editing,
  onClose,
  onSaved,
}: {
  editing: LeadStatusDto | 'new' | null;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const { t } = useI18n();
  // Remounts per target, so the form always starts from the right row.
  return (
    <Modal open={editing !== null} onClose={onClose} title={editing === 'new' ? t.crm.statuses.add : t.crm.statuses.edit} size="sm">
      {editing !== null && <StatusForm key={editing === 'new' ? 'new' : editing.id} editing={editing} onClose={onClose} onSaved={onSaved} />}
    </Modal>
  );
}

function StatusForm({
  editing,
  onClose,
  onSaved,
}: {
  editing: LeadStatusDto | 'new';
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const { t } = useI18n();
  const row = editing === 'new' ? null : editing;
  const [name, setName] = useState(row?.name ?? '');
  const [color, setColor] = useState<LeadStatusColor>(row?.color ?? 'sky');
  const [isDefault, setIsDefault] = useState(false);
  const [busy, setBusy] = useState(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      if (row) await crmApi.updateStatus(row.id, { name: name.trim(), color, ...(isDefault ? { isDefault: true } : {}) });
      else await crmApi.createStatus({ name: name.trim(), color, isDefault });
      await onSaved();
      onClose();
    } catch (err) {
      fail(err, t.crm.detail.saveFailed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-4">
      <Input label={t.crm.statuses.name} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoFocus />
      <div>
        <p className="mb-1.5 text-sm font-medium text-slate-700">{t.crm.statuses.color}</p>
        <div className="flex flex-wrap gap-2">
          {LEAD_STATUS_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              aria-pressed={color === c}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs ${
                color === c ? 'border-sky-500 bg-sky-50' : 'border-slate-200'
              }`}
            >
              <span className={`h-2.5 w-2.5 rounded-full ${DOT[c]}`} />
              {t.crm.statuses.colors[c]}
            </button>
          ))}
        </div>
      </div>
      {!row?.isDefault && (
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} />
          {t.crm.statuses.isDefault}
        </label>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>{t.common.cancel}</Button>
        <Button type="submit" disabled={busy || !name.trim()}>{t.common.save}</Button>
      </div>
    </form>
  );
}

// ── Campaigns ─────────────────────────────────────────────────────────────

/**
 * The address to paste into the advert.
 *
 * Built from the page the owner is on, so the link a test environment shows
 * points at that environment and production's points at production — nothing
 * to configure and nothing to get wrong. The `utm_*` tags are for Instagram's
 * own reporting; the lead is labelled by `c`, which is ours.
 */
function adLink(c: LeadCampaignDto): string {
  const slug = c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'campaign';
  const q = new URLSearchParams({ c: c.code, utm_source: c.source, utm_medium: 'paid', utm_campaign: slug });
  return `${window.location.origin}/apply?${q.toString()}`;
}

function CampaignsView() {
  const { t } = useI18n();
  const refresh = useRefresh(CRM_KEYS);
  const { data: campaigns, isLoading } = useLeadCampaigns();
  const [adding, setAdding] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      window.setTimeout(() => setCopied((c) => (c === key ? null : c)), 2000);
    } catch {
      showCopy({ title: t.crm.campaigns.copy, text: text });
    }
  };

  const remove = async (c: LeadCampaignDto) => {
    if (!(await ask({ message: t.crm.campaigns.confirmDelete(c.name), action: 'delete' }))) return;
    try {
      await crmApi.removeCampaign(c.id);
      await refresh();
    } catch (err) {
      fail(err, t.crm.detail.saveFailed);
    }
  };

  const plain = `${window.location.origin}/apply`;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="max-w-2xl">
          <h3 className="font-semibold text-slate-900">{t.crm.campaigns.heading}</h3>
          <p className="text-sm text-slate-500">{t.crm.campaigns.intro}</p>
        </div>
        <Button onClick={() => setAdding(true)}>
          <Plus size={18} /> {t.crm.campaigns.add}
        </Button>
      </div>

      {isLoading ? (
        <Spinner />
      ) : (
        <div className="space-y-3">
          {(campaigns ?? []).length === 0 && (
            <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-400">
              {t.crm.campaigns.empty}
            </p>
          )}
          {(campaigns ?? []).map((c) => (
            <LinkCard
              key={c.id}
              title={c.name}
              badge={t.crm.campaigns.sources[c.source]}
              meta={t.crm.campaigns.leadCount(c.leadCount)}
              link={adLink(c)}
              copied={copied === c.id}
              onCopy={() => copy(c.id, adLink(c))}
              onDelete={() => remove(c)}
            />
          ))}
          <LinkCard
            title={t.crm.campaigns.plainLinkTitle}
            meta={t.crm.campaigns.plainLinkBody}
            link={plain}
            copied={copied === 'plain'}
            onCopy={() => copy('plain', plain)}
          />
        </div>
      )}

      <Modal open={adding} onClose={() => setAdding(false)} title={t.crm.campaigns.add} size="sm">
        {adding && <CampaignForm onClose={() => setAdding(false)} onSaved={refresh} />}
      </Modal>
    </div>
  );
}

function LinkCard({
  title, badge, meta, link, copied, onCopy, onDelete,
}: {
  title: string;
  badge?: string;
  meta: string;
  link: string;
  copied: boolean;
  onCopy: () => void;
  onDelete?: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-semibold text-slate-900">{title}</p>
        {badge && <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{badge}</span>}
        <span className="text-xs text-slate-500">{meta}</span>
        {onDelete && (
          <button onClick={onDelete} className="ml-auto rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-rose-600">
            <Trash2 size={15} />
          </button>
        )}
      </div>
      <div className="mt-2 flex items-center gap-2">
        <Link2 size={14} className="shrink-0 text-slate-400" />
        <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-700" />
        <Button variant="secondary" size="sm" onClick={onCopy}>
          {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? t.crm.campaigns.copied : t.crm.campaigns.copy}
        </Button>
      </div>
    </div>
  );
}

function CampaignForm({ onClose, onSaved }: { onClose: () => void; onSaved: () => void | Promise<void> }) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [source, setSource] = useState<LeadSource>('instagram');
  const [busy, setBusy] = useState(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      await crmApi.createCampaign({ name: name.trim(), source });
      await onSaved();
      onClose();
    } catch (err) {
      fail(err, t.crm.detail.saveFailed);
    } finally {
      setBusy(false);
    }
  };

  const sources = useMemo(() => LEAD_SOURCES, []);
  return (
    <form onSubmit={save} className="space-y-4">
      <Input label={t.crm.campaigns.name} value={name} onChange={(e) => setName(e.target.value)} placeholder={t.crm.campaigns.namePlaceholder} maxLength={120} autoFocus />
      <Select label={t.crm.campaigns.source} value={source} onChange={(e) => setSource(e.target.value as LeadSource)}>
        {sources.map((s) => (
          <option key={s} value={s}>{t.crm.campaigns.sources[s]}</option>
        ))}
      </Select>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>{t.common.cancel}</Button>
        <Button type="submit" disabled={busy || !name.trim()}>{t.common.save}</Button>
      </div>
    </form>
  );
}
