import { useEffect, useState } from 'react';
import { CheckCircle2, Download, FilePlus2, FileText, Trash2 } from 'lucide-react';
import type { StudentContractDto } from '@edu/contracts';
import { contractsApi } from '@/api/resources';
import { ApiError, saveFile } from '@/api/http';
import { Button, Modal, Select, Spinner } from '@/components/ui';
import { useCan } from '@/lib/permissions';
import { formatDateTime } from '@/lib/format';
import { useContractTemplates, useRefresh, useStudentContracts } from '@/queries/hooks';
import { CONTRACT_KEYS } from '@/queries/keys';
import { useI18n } from '@/i18n';

interface StudentInfo {
  studentId: string;
  /** What `{studentfullname}` becomes. */
  studentName: string;
  /** What `{parentfullname}` becomes; empty is shown as empty, not invented. */
  guardianName: string | null;
}

async function download(contract: StudentContractDto, format: 'pdf' | 'docx', failed: string) {
  try {
    saveFile(await contractsApi.download(contract.id, format), `${contract.templateName}.${format}`);
  } catch (err) {
    window.alert(err instanceof ApiError ? err.message : failed);
  }
}

function DownloadButtons({ contract }: { contract: StudentContractDto }) {
  const { t } = useI18n();
  return (
    <div className="flex items-center gap-1">
      <Button size="sm" onClick={() => download(contract, 'pdf', t.studentContracts.failed)}>
        <Download size={14} /> {t.studentContracts.pdf}
      </Button>
      <Button size="sm" variant="secondary" onClick={() => download(contract, 'docx', t.studentContracts.failed)}>
        <Download size={14} /> {t.studentContracts.word}
      </Button>
    </div>
  );
}

/**
 * "Add contract" on a student's profile: pick a template, see exactly what
 * will be written into it, make it, download it. Hidden without the
 * "Make contracts for students" permission.
 */
export function StudentContractButton({ studentId, studentName, guardianName }: StudentInfo) {
  const { t } = useI18n();
  const can = useCan();
  const [open, setOpen] = useState(false);
  if (!can('students.contracts')) return null;

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <FilePlus2 size={16} /> {t.studentContracts.add}
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title={t.studentContracts.title} size="sm">
        {open && (
          <MakeContract studentId={studentId} studentName={studentName} guardianName={guardianName} onClose={() => setOpen(false)} />
        )}
      </Modal>
    </>
  );
}

function MakeContract({ studentId, studentName, guardianName, onClose }: StudentInfo & { onClose: () => void }) {
  const { t } = useI18n();
  const refresh = useRefresh(CONTRACT_KEYS);
  const { data: templates, isLoading } = useContractTemplates();
  const [templateId, setTemplateId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<StudentContractDto | null>(null);

  // With one template there is nothing to choose; preselect the first anyway.
  useEffect(() => {
    if (!templateId && templates && templates.length > 0) setTemplateId(templates[0].id);
  }, [templates, templateId]);

  const values = [
    { key: 'studentfullname', label: t.contracts.placeholders.studentfullname, value: studentName.trim() },
    { key: 'parentfullname', label: t.contracts.placeholders.parentfullname, value: (guardianName ?? '').trim() },
  ];
  const anyEmpty = values.some((v) => !v.value);

  const make = async () => {
    if (!templateId || busy) return;
    setBusy(true);
    setError(null);
    try {
      setMade(await contractsApi.make(studentId, templateId));
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.studentContracts.failed);
    } finally {
      setBusy(false);
    }
  };

  if (isLoading) return <Spinner />;

  if (made) {
    return (
      <div className="space-y-4 text-center">
        <CheckCircle2 size={40} className="mx-auto text-emerald-500" />
        <p className="text-sm font-medium text-slate-900">{made.templateName}</p>
        <div className="flex justify-center">
          <DownloadButtons contract={made} />
        </div>
        <div className="flex justify-end">
          <Button variant="secondary" onClick={onClose}>{t.common.close}</Button>
        </div>
      </div>
    );
  }

  if ((templates ?? []).length === 0) {
    return <p className="rounded-lg bg-amber-50 px-3 py-3 text-sm text-amber-800">{t.studentContracts.noTemplates}</p>;
  }

  return (
    <div className="space-y-4">
      <Select label={t.studentContracts.template} value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
        {(templates ?? []).map((tpl) => (
          <option key={tpl.id} value={tpl.id}>{tpl.name}</option>
        ))}
      </Select>

      <div>
        <p className="mb-1.5 text-sm font-medium text-slate-700">{t.studentContracts.willFill}</p>
        <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {values.map((v) => (
            <div key={v.key} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <span className="text-slate-500">
                <code className="mr-2 font-mono text-xs text-slate-400">{`{${v.key}}`}</code>
                {v.label}
              </span>
              <span className={v.value ? 'font-medium text-slate-900' : 'italic text-amber-700'}>
                {v.value || t.studentContracts.emptyValue}
              </span>
            </div>
          ))}
        </div>
        {anyEmpty && <p className="mt-1.5 text-xs text-amber-700">{t.studentContracts.emptyHint}</p>}
      </div>

      {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>{t.common.cancel}</Button>
        <Button onClick={make} disabled={busy || !templateId}>
          {busy ? t.studentContracts.creating : t.studentContracts.create}
        </Button>
      </div>
    </div>
  );
}

/** The student's Contracts tab: every contract made, newest first, each downloadable again. */
export function StudentContractList({ studentId }: { studentId: string }) {
  const { t } = useI18n();
  const can = useCan();
  const refresh = useRefresh(CONTRACT_KEYS);
  const { data: contracts, isLoading } = useStudentContracts(studentId);

  const remove = async (c: StudentContractDto) => {
    if (!window.confirm(t.studentContracts.confirmDelete(c.templateName))) return;
    try {
      await contractsApi.remove(c.id);
      await refresh();
    } catch (err) {
      window.alert(err instanceof ApiError ? err.message : t.studentContracts.failed);
    }
  };

  if (isLoading) return <Spinner />;
  if ((contracts ?? []).length === 0) {
    return <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-400">{t.studentContracts.empty}</p>;
  }

  return (
    <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
      {(contracts ?? []).map((c) => (
        <div key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
            <FileText size={18} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-slate-900">{c.templateName}</p>
            <p className="text-xs text-slate-500">
              {t.studentContracts.made(formatDateTime(c.createdAt))}
              {c.createdByName && ` · ${t.studentContracts.by(c.createdByName)}`}
            </p>
          </div>
          <DownloadButtons contract={c} />
          {can('students.contracts') && (
            <button onClick={() => remove(c)} title={t.contracts.delete} aria-label={t.contracts.delete} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600">
              <Trash2 size={16} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
