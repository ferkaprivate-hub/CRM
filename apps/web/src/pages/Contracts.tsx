import { useRef, useState, type FormEvent } from 'react';
import { Download, FileSignature, FileText, Pencil, Trash2, Upload } from 'lucide-react';
import { CONTRACT_PLACEHOLDERS, type ContractTemplateDto } from '@edu/contracts';
import { contractsApi } from '@/api/resources';
import { ApiError, saveFile } from '@/api/http';
import { Button, EmptyState, Input, Modal, PageHeader, Spinner } from '@/components/ui';
import { useCan } from '@/lib/permissions';
import { formatDate } from '@/lib/format';
import { useContractTemplates, useRefresh } from '@/queries/hooks';
import { CONTRACT_KEYS } from '@/queries/keys';
import { useI18n } from '@/i18n';

/** "38 KB", "1.2 MB" — templates are small, so kilobytes are the usual answer. */
function size(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/**
 * The Contracts menu: the organization's own contract templates.
 *
 * A template is a Word file with `{placeholders}`. The sample shows how they
 * are written; the list below is what the student "add contract" dialog
 * offers. Replacing or deleting a template never changes a contract already
 * made — each one keeps its own filled-in file.
 */
export function Contracts() {
  const { t } = useI18n();
  const can = useCan();
  const refresh = useRefresh(CONTRACT_KEYS);
  const { data: templates, isLoading } = useContractTemplates();
  const [uploading, setUploading] = useState(false);
  const [renaming, setRenaming] = useState<ContractTemplateDto | null>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  const [replaceFor, setReplaceFor] = useState<ContractTemplateDto | null>(null);

  const fail = (err: unknown) => window.alert(err instanceof ApiError ? err.message : t.contracts.failed);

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
    if (!window.confirm(t.contracts.confirmDelete(tpl.name))) return;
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
              <Button onClick={() => setUploading(true)}>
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
        <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {(templates ?? []).map((tpl) => (
            <div key={tpl.id} className="flex flex-wrap items-start gap-3 px-4 py-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
                <FileText size={20} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900">{tpl.name}</p>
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
                    <button onClick={() => setRenaming(tpl)} title={t.contracts.rename} aria-label={t.contracts.rename} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600">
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

      {/* One hidden picker serves every "replace file" button. */}
      <input
        ref={replaceInput}
        type="file"
        accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        className="hidden"
        onChange={(e) => onReplacePicked(e.target.files?.[0])}
      />

      <Modal open={uploading} onClose={() => setUploading(false)} title={t.contracts.upload} size="sm">
        {uploading && <UploadForm onClose={() => setUploading(false)} onSaved={refresh} />}
      </Modal>

      <Modal open={renaming !== null} onClose={() => setRenaming(null)} title={t.contracts.rename} size="sm">
        {renaming && <RenameForm template={renaming} onClose={() => setRenaming(null)} onSaved={refresh} />}
      </Modal>
    </div>
  );
}

function UploadForm({ onClose, onSaved }: { onClose: () => void; onSaved: () => void | Promise<void> }) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    try {
      await contractsApi.upload(file, name.trim() || undefined);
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
      <Input label={t.contracts.nameLabel} value={name} onChange={(e) => setName(e.target.value)} placeholder={t.contracts.namePlaceholder} maxLength={200} />
      <div>
        <label className="mb-1.5 block text-sm font-medium text-slate-700">{t.contracts.fileLabel}</label>
        <input
          type="file"
          accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="block w-full text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-sky-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-sky-700 hover:file:bg-sky-100"
        />
      </div>
      {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>{t.common.cancel}</Button>
        <Button type="submit" disabled={busy || !file}>{busy ? t.contracts.saving : t.contracts.save}</Button>
      </div>
    </form>
  );
}

function RenameForm({ template, onClose, onSaved }: { template: ContractTemplateDto; onClose: () => void; onSaved: () => void | Promise<void> }) {
  const { t } = useI18n();
  const [name, setName] = useState(template.name);
  const [busy, setBusy] = useState(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      await contractsApi.rename(template.id, name.trim());
      await onSaved();
      onClose();
    } catch (err) {
      window.alert(err instanceof ApiError ? err.message : t.contracts.failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-4">
      <Input label={t.contracts.nameLabel} value={name} onChange={(e) => setName(e.target.value)} maxLength={200} autoFocus />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>{t.common.cancel}</Button>
        <Button type="submit" disabled={busy || !name.trim()}>{t.contracts.save}</Button>
      </div>
    </form>
  );
}
