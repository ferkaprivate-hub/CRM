import { useState, type FormEvent } from 'react';
import { ArrowRightLeft, FileText, History, UserMinus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { StudentAcademicDto } from '@edu/contracts';
import { schoolApi } from '@/api/school';
import { ApiError } from '@/api/http';
import { Badge, Button, EmptyState, Modal, Select, Spinner } from '@/components/ui';
import { RemoveFromSchoolModal, TransferModal } from '@/components/school/StudentMovementModals';
import { useI18n } from '@/i18n';
import { formatDate } from '@/lib/format';
import { gradeTone, overallLabel, overallTone, periodLabel } from '@/lib/school';
import { useAcademicYears, useSchoolClasses, useStudentAcademic, useTranscripts } from '@/queries/school';
import { useRefresh } from '@/queries/hooks';
import { SCHOOL_KEYS } from '@/queries/keys';

/** Header actions on a school student: Tabel, transfer, remove from school. */
export function SchoolStudentActions({ studentId, studentName }: { studentId: string; studentName: string }) {
  const { t } = useI18n();
  const { data: academic } = useStudentAcademic(studentId);
  const currentYearId = academic?.currentClass?.academicYearId;
  const { data: classes } = useSchoolClasses({ academicYearId: currentYearId });
  const [transferOpen, setTransferOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [tabelOpen, setTabelOpen] = useState(false);

  return (
    <>
      <Button variant="secondary" onClick={() => setTabelOpen(true)}>
        <FileText size={16} /> {t.school.tabel.action}
      </Button>
      <Button variant="secondary" onClick={() => setTransferOpen(true)} disabled={!academic?.currentClass}>
        <ArrowRightLeft size={16} /> {t.school.transfer.action}
      </Button>
      <Button variant="secondary" onClick={() => setRemoveOpen(true)}>
        <UserMinus size={16} /> {t.school.removal.action}
      </Button>

      {transferOpen && (
        <TransferModal
          open
          onClose={() => setTransferOpen(false)}
          studentId={studentId}
          studentName={studentName}
          classes={(classes ?? []).filter((c) => c.id !== academic?.currentClass?.classId)}
        />
      )}
      {removeOpen && (
        <RemoveFromSchoolModal open onClose={() => setRemoveOpen(false)} studentId={studentId} studentName={studentName} />
      )}
      {tabelOpen && <TabelModal studentId={studentId} academic={academic} onClose={() => setTabelOpen(false)} />}
    </>
  );
}

/** Choose a year and scope, generate the document, open the printable page. */
function TabelModal({
  studentId,
  academic,
  onClose,
}: {
  studentId: string;
  academic: StudentAcademicDto | undefined;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const refresh = useRefresh(SCHOOL_KEYS);
  const years = academic?.years ?? [];
  const [yearId, setYearId] = useState(years[0]?.academicYearId ?? '');
  const [periodId, setPeriodId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const periods = years.find((y) => y.academicYearId === yearId)?.periods ?? [];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const created = await schoolApi.createTranscript({
        studentId,
        academicYearId: yearId,
        gradingPeriodId: periodId || null,
      });
      await refresh();
      onClose();
      navigate(`/school/tabel/${created.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.school.tabel.failed);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={t.school.tabel.title} size="sm">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-500">{t.school.tabel.body}</p>
        {years.length === 0 ? (
          <p className="text-sm text-rose-600">{t.school.profile.historyEmpty}</p>
        ) : (
          <>
            <Select label={`${t.school.tabel.year} *`} value={yearId} onChange={(e) => { setYearId(e.target.value); setPeriodId(''); }}>
              {years.map((y) => (
                <option key={y.academicYearId} value={y.academicYearId}>{y.academicYearName}</option>
              ))}
            </Select>
            <Select label={t.school.tabel.scope} value={periodId} onChange={(e) => setPeriodId(e.target.value)}>
              <option value="">{t.school.tabel.fullYear}</option>
              {periods.map((p) => (
                <option key={p.id} value={p.id}>{periodLabel(t, p)}</option>
              ))}
            </Select>
          </>
        )}
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>{t.common.cancel}</Button>
          <Button type="submit" disabled={saving || !yearId}>{saving ? t.common.saving : t.school.tabel.generate}</Button>
        </div>
      </form>
    </Modal>
  );
}

/** Every class the student has been in, and any departure from the school. */
export function AcademicHistoryTab({ studentId }: { studentId: string }) {
  const { t } = useI18n();
  const { data, isLoading } = useStudentAcademic(studentId);
  const { data: transcripts } = useTranscripts(studentId);
  const navigate = useNavigate();

  if (isLoading) return <Spinner />;
  const history = data?.history ?? [];

  return (
    <div className="space-y-4">
      {history.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <EmptyState icon={<History size={32} />} title={t.school.profile.academicHistory} description={t.school.profile.historyEmpty} />
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="px-6 py-3">{t.school.common.academicYear}</th>
                <th className="px-6 py-3">{t.school.common.class}</th>
                <th className="px-6 py-3">{t.school.profile.period}</th>
                <th className="px-6 py-3">{t.common.status}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.map((h) => (
                <tr key={h.id} className="transition hover:bg-slate-50/50">
                  <td className="px-6 py-4 text-sm text-slate-600">{h.academicYearName}</td>
                  <td className="px-6 py-4 font-medium text-slate-900">{h.className}</td>
                  <td className="px-6 py-4 text-sm text-slate-500">
                    {formatDate(h.startDate)} {t.school.profile.until}{' '}
                    {h.endDate ? formatDate(h.endDate) : t.school.profile.present}
                  </td>
                  <td className="px-6 py-4 text-sm text-slate-500">
                    {h.endReason ? t.school.profile.endReason[h.endReason] : <Badge status="active" />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {(data?.exits ?? []).map((exit) => (
        <div key={exit.id} className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {t.school.removal.leftOn(formatDate(exit.exitDate))}
          {exit.destinationSchool ? ` · ${exit.destinationSchool}` : ''}
          {exit.reason ? ` · ${exit.reason}` : ''}
        </div>
      ))}

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="text-sm font-semibold text-slate-700">{t.school.profile.tabels}</h3>
        {(transcripts ?? []).length === 0 ? (
          <p className="mt-2 text-sm text-slate-400">{t.school.profile.noTabels}</p>
        ) : (
          <div className="mt-3 divide-y divide-slate-100">
            {(transcripts ?? []).map((doc) => (
              <div key={doc.id} className="flex items-center justify-between py-2">
                <div>
                  <p className="text-sm font-medium text-slate-800">{doc.documentNumber}</p>
                  <p className="text-xs text-slate-400">
                    {doc.snapshot.academicYearName}
                    {doc.snapshot.periodName ? ` · ${doc.snapshot.periodName}` : ''} · {formatDate(doc.createdAt.slice(0, 10))}
                  </p>
                </div>
                <Button size="sm" variant="secondary" onClick={() => navigate(`/school/tabel/${doc.id}`)}>
                  {t.school.profile.openTabel}
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Period and year grades per subject, one block per academic year. */
export function SchoolGradesTab({ studentId }: { studentId: string }) {
  const { t } = useI18n();
  const { data, isLoading } = useStudentAcademic(studentId);
  const { data: years } = useAcademicYears();

  if (isLoading) return <Spinner />;
  const records = data?.years ?? [];

  if (records.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <EmptyState icon={<History size={32} />} title={t.school.profile.grades} description={t.school.profile.noGrades} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {records.map((year) => {
        const periods = year.periods.length
          ? year.periods
          : (years ?? []).find((y) => y.id === year.academicYearId)?.periods ?? [];
        return (
          <div key={year.academicYearId} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/60 px-5 py-3">
              <div>
                <p className="text-sm font-semibold text-slate-900">{year.academicYearName}</p>
                <p className="text-xs text-slate-500">{year.className ?? t.school.profile.noClass}</p>
              </div>
              <p className="text-sm">
                <span className="text-slate-500">{t.school.profile.overall}: </span>
                <span className={`font-semibold ${overallTone(year.overall)}`}>{overallLabel(t, year.overall)}</span>
              </p>
            </div>
            {year.subjects.length === 0 ? (
              <p className="px-5 py-4 text-sm text-slate-400">{t.school.profile.noGrades}</p>
            ) : (
              <table className="w-full">
                <thead>
                  <tr className="border-b border-slate-100 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-5 py-2.5">{t.school.common.subject}</th>
                    {periods.map((p) => (
                      <th key={p.id} className="w-16 px-2 py-2.5 text-center">{periodLabel(t, p)}</th>
                    ))}
                    <th className="w-20 px-2 py-2.5 text-center">{t.school.grades.yearFinal}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {year.subjects.map((s) => (
                    <tr key={s.subjectId}>
                      <td className="px-5 py-2.5 text-sm text-slate-800">{s.subjectName}</td>
                      {periods.map((p) => (
                        <td key={p.id} className="px-2 py-2.5 text-center">
                          <span className={`inline-flex h-7 w-7 items-center justify-center rounded-lg text-sm font-semibold ring-1 ring-inset ${gradeTone(s.periodFinals[p.id])}`}>
                            {s.periodFinals[p.id] ?? '—'}
                          </span>
                        </td>
                      ))}
                      <td className="px-2 py-2.5 text-center">
                        <span className={`inline-flex h-7 w-7 items-center justify-center rounded-lg text-sm font-bold ring-1 ring-inset ${gradeTone(s.yearFinal)}`}>
                          {s.yearFinal ?? '—'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        );
      })}
    </div>
  );
}
