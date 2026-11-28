import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Download, FileSignature, FileText, Pencil, Search, Trash2, Upload } from 'lucide-react';
import { CONTRACT_PLACEHOLDERS, type ContractTemplateDto } from '@edu/contracts';
import { contractsApi } from '@/api/resources';
import { ApiError, saveFile } from '@/api/http';
import { Button, EmptyState, Input, Modal, PageHeader, Select, Spinner } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useCan } from '@/lib/permissions';
import { formatDate } from '@/lib/format';
import { useContractTemplates, useRefresh, useSettings } from '@/queries/hooks';
import { useAcademicYears, useSchoolClasses, useSchoolSubjects } from '@/queries/school';
import { CONTRACT_KEYS } from '@/queries/keys';
import { useI18n } from '@/i18n';
import { TargetLine } from '@/components/ContractTargetLine';
import { ask, notify } from '@/lib/feedback';

/** "38 KB", "1.2 MB" — templates are small, so kilobytes are the usual answer. */
function size(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** What a ready-made contract is for: class + subject in a school, a subject in a course centre. */
interface Target {
  academicYearId: string;
  classId: string;
  subjectId: string;
  subjectName: string;
}

const EMPTY_TARGET: Target = { academicYearId: '', classId: '', subjectId: '', subjectName: '' };

/**
 * The Contracts menu: ready-made contracts, each a title, a Word file with
 * `{placeholders}`, and the class and subject it is for (a subject only, in a
 * course centre). A student's "add contract" dialog picks from these.
 * Replacing or deleting one never changes a contract already made — each
 * keeps its own filled-in file.
 */
export function Contracts() {
  const { t } = useI18n();
  const can = useCan();
  const refresh = useRefresh(CONTRACT_KEYS);
  const { data: templates, isLoading } = useContractTemplates();
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<ContractTemplateDto | null>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  const [replaceFor, setReplaceFor] = useState<ContractTemplateDto | null>(null);

  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (templates ?? []).filter((tpl) => !term || tpl.name.toLowerCase().includes(term));
  }, [templates, search]);

  const fail = (err: unknown) => notify.error(err instanceof ApiError ? err.message : t.contracts.failed);

  const downloadSample = async () => {
    try {
      saveFile(await contractsApi.sample(), 'contract-template.docx');
    } catch (err) {
      fail(err);
    }
  };

  const downloadTemplate = async (tpl: ContractTemplateDto) => {
    try {
      saveFile(await contractsApi.templateFile(tpl.id), tpl.fileName);
    } catch (err) {
      fail(err);
    }
  };

  const remove = async (tpl: ContractTemplateDto) => {
    if (!(await ask({ message: t.contracts.confirmDelete(tpl.name), action: 'delete' }))) return;
    try {
      await contractsApi.removeTemplate(tpl.id);
      await refresh();
    } catch (err) {
      fail(err);
    }
  };

  const onReplacePicked = async (file: File | undefined) => {
    const tpl = replaceFor;
    setReplaceFor(null);
    if (replaceInput.current) replaceInput.current.value = '';
    if (!file || !tpl) return;
    try {
      await contractsApi.replaceFile(tpl.id, file);
      await refresh();
    } catch (err) {
      fail(err);
    }
  };

  return (
    <div>
      <PageHeader
        title={t.contracts.title}
        subtitle={t.contracts.subtitle}
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={downloadSample}>
              <Download size={18} /> {t.contracts.sample}
            </Button>
            {can('contracts.create') && (
              <Button onClick={() => setCreating(true)}>
                <Upload size={18} /> {t.contracts.upload}
              </Button>
            )}
          </div>
        }
      />

      {/* How placeholders are written — the one thing a template author must get right. */}
      <div className="mb-5 rounded-xl border border-sky-200 bg-sky-50 p-4">
        <h3 className="text-sm font-semibold text-sky-900">{t.contracts.howTitle}</h3>
        <p className="mt-1 text-sm text-slate-600">{t.contracts.howBody}</p>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {CONTRACT_PLACEHOLDERS.map((p) => (
            <li key={p} className="flex items-center gap-3 rounded-lg bg-white px-3 py-2 text-sm">
              <code className="select-all rounded bg-slate-100 px-2 py-0.5 font-mono text-slate-900">{`{${p}}`}</code>
              <span className="text-slate-600">{t.contracts.placeholders[p]}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-slate-500">{t.contracts.more}</p>
      </div>

      {isLoading ? (
        <Spinner />
      ) : (templates ?? []).length === 0 ? (
        <EmptyState icon={<FileSignature size={40} />} title={t.contracts.emptyTitle} description={t.contracts.emptyBody} />
      ) : (
        <>
          <div className="relative mb-3">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.contracts.search}
              className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
            />
          </div>
          {shown.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-400">{t.contracts.noResults}</p>
          ) : (
            <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
              {shown.map((tpl) => (
                <div key={tpl.id} className="flex flex-wrap items-start gap-3 px-4 py-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
                    <FileText size={20} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900">{tpl.name}</p>
                    <TargetLine tpl={tpl} />
                    <p className="mt-0.5 text-xs text-slate-500">
                      {tpl.fileName} · {size(tpl.size)} ·{' '}
                      {tpl.uploadedByName
                        ? t.contracts.uploadedBy(tpl.uploadedByName, formatDate(tpl.updatedAt))
                        : t.contracts.uploaded(formatDate(tpl.updatedAt))}
                    </p>
                    {tpl.unknownPlaceholders.length > 0 && (
                      <p className="mt-1 text-xs text-amber-700">
                        {t.contracts.unknown(tpl.unknownPlaceholders.map((p) => `{${p}}`).join(', '))}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button onClick={() => downloadTemplate(tpl)} title={t.contracts.download} aria-label={t.contracts.download} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600">
                      <Download size={16} />
                    </button>
                    {can('contracts.update') && (
                      <>
                        <button onClick={() => { setReplaceFor(tpl); replaceInput.current?.click(); }} title={t.contracts.replace} aria-label={t.contracts.replace} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600">
                          <Upload size={16} />
                        </button>
                        <button onClick={() => setEditing(tpl)} title={t.contracts.edit} aria-label={t.contracts.edit} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600">
                          <Pencil size={16} />
                        </button>
                      </>
                    )}
                    {can('contracts.delete') && (
                      <button onClick={() => remove(tpl)} title={t.contracts.delete} aria-label={t.contracts.delete} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600">
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* One hidden picker serves every "replace file" button. */}
      <input
        ref={replaceInput}
        type="file"
        accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        className="hidden"
        onChange={(e) => onReplacePicked(e.target.files?.[0])}
      />

      <Modal open={creating} onClose={() => setCreating(false)} title={t.contracts.upload}>
        {creating && <ContractForm onClose={() => setCreating(false)} onSaved={refresh} />}
      </Modal>

      <Modal open={editing !== null} onClose={() => setEditing(null)} title={t.contracts.edit}>
        {editing && <ContractForm existing={editing} onClose={() => setEditing(null)} onSaved={refresh} />}
      </Modal>
    </div>
  );
}

/**
 * Create a ready-made contract (with its file), or edit one's title, class and
 * subject. A school picks a year, then a class in it, then a subject; a course
 * centre picks a subject from its own list in Settings.
 */
function ContractForm({
  existing,
  onClose,
  onSaved,
}: {
  existing?: ContractTemplateDto;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const { t } = useI18n();
  const { organization } = useAuth();
  const isSchool = organization?.type === 'private_school';
  const [name, setName] = useState(existing?.name ?? '');
  const [target, setTarget] = useState<Target>(
    existing
      ? {
          academicYearId: existing.academicYearId ?? '',
          classId: existing.classId ?? '',
          subjectId: existing.subjectId ?? '',
          subjectName: isSchool ? '' : (existing.subjectName ?? ''),
        }
      : EMPTY_TARGET,
  );
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const complete = isSchool ? Boolean(target.classId && target.subjectId) : Boolean(target.subjectName);
  const ready = complete && (existing || file) && !busy;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError(null);
    const fields = isSchool
      ? { name: name.trim() || undefined, classId: target.classId, subjectId: target.subjectId }
      : { name: name.trim() || undefined, subjectName: target.subjectName };
    try {
      if (existing) await contractsApi.update(existing.id, fields);
      else await contractsApi.upload(file!, fields);
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.contracts.failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-4">
      <Input
        label={t.contracts.nameLabel}
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder={t.contracts.namePlaceholder}
        maxLength={200}
        autoFocus
      />
      {isSchool ? <SchoolTarget target={target} onChange={setTarget} /> : <CentreTarget target={target} onChange={setTarget} />}
      {existing ? (
        <p className="text-xs text-slate-500">{t.contracts.replaceHint}</p>
      ) : (
        <div>
          <label className="mb-1.5 block text-sm font-medium text-slate-700">{t.contracts.fileLabel} *</label>
          <input
            type="file"
            accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block w-full text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-sky-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-sky-700 hover:file:bg-sky-100"
          />
        </div>
      )}
      {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>{t.common.cancel}</Button>
        <Button type="submit" disabled={!ready}>{busy ? t.contracts.saving : t.contracts.save}</Button>
      </div>
    </form>
  );
}

function SchoolTarget({ target, onChange }: { target: Target; onChange: (t: Target) => void }) {
  const { t } = useI18n();
  const { data: years } = useAcademicYears();
  const { data: subjects } = useSchoolSubjects();
  const { data: classes, isFetching } = useSchoolClasses({ academicYearId: target.academicYearId || undefined });

  // Open on the running year, or the newest one, so the usual case is one click.
  useEffect(() => {
    if (target.academicYearId || !years || years.length === 0) return;
    const pick = years.find((y) => y.status === 'active') ?? years[0];
    onChange({ ...target, academicYearId: pick.id });
  }, [years, target, onChange]);

  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <Select
        label={t.contracts.yearLabel}
        value={target.academicYearId}
        onChange={(e) => onChange({ ...target, academicYearId: e.target.value, classId: '' })}
      >
        {(years ?? []).map((y) => (
          <option key={y.id} value={y.id}>{y.name}</option>
        ))}
      </Select>
      <div>
        <Select label={`${t.contracts.classLabel} *`} value={target.classId} onChange={(e) => onChange({ ...target, classId: e.target.value })}>
          <option value="">{t.contracts.choose}</option>
          {(classes ?? []).map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </Select>
        {!isFetching && target.academicYearId && (classes ?? []).length === 0 && (
          <p className="mt-1 text-xs text-amber-700">{t.contracts.noClasses}</p>
        )}
      </div>
      <Select label={`${t.contracts.subjectLabel} *`} value={target.subjectId} onChange={(e) => onChange({ ...target, subjectId: e.target.value })}>
        <option value="">{t.contracts.choose}</option>
        {(subjects ?? []).filter((s) => !s.archived || s.id === target.subjectId).map((s) => (
          <option key={s.id} value={s.id}>{s.name}</option>
        ))}
      </Select>
    </div>
  );
}

function CentreTarget({ target, onChange }: { target: Target; onChange: (t: Target) => void }) {
  const { t } = useI18n();
  const { data: settings } = useSettings();
  const subjects = settings?.subjects ?? [];
  // A contract saved under a subject since removed from Settings keeps it selectable.
  const options = target.subjectName && !subjects.includes(target.subjectName) ? [target.subjectName, ...subjects] : subjects;

  return (
    <div>
      <Select label={`${t.contracts.subjectLabel} *`} value={target.subjectName} onChange={(e) => onChange({ ...target, subjectName: e.target.value })}>
        <option value="">{t.contracts.choose}</option>
        {options.map((s) => (
          <option key={s} value={s}>{s}</option>
        ))}
      </Select>
      {subjects.length === 0 && <p className="mt-1 text-xs text-amber-700">{t.contracts.noSubjects}</p>}
    </div>
  );
}
