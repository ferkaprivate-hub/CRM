import { ArrowLeft, Printer } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, EmptyState, Spinner } from '@/components/ui';
import { useI18n } from '@/i18n';
import { formatDate } from '@/lib/format';
import { gradeTone, overallLabel, studentNumber } from '@/lib/school';
import { useTranscript } from '@/queries/school';
import { usePrint } from '@/lib/print';

/**
 * The Tabel as an A4 page, ready to print or save as PDF from the browser.
 *
 * It renders the stored snapshot, not today's grades: the document must always
 * show what it said when it was issued under that number.
 */
export function TabelPrint() {
  const { t } = useI18n();
  const print = usePrint();
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const { data: transcript, isLoading } = useTranscript(id);

  if (isLoading) return <Spinner />;
  if (!transcript) {
    return <EmptyState icon={<Printer size={32} />} title={t.school.tabel.notFound} description={t.school.tabel.notFound} />;
  }

  const s = transcript.snapshot;

  return (
    <div className="min-h-screen bg-slate-100 py-6 print:bg-white print:py-0">
      <div className="mx-auto flex max-w-[210mm] items-center justify-between px-4 pb-4 print:hidden" data-print-hide>
        <button onClick={() => navigate(-1)} className="flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900">
          <ArrowLeft size={16} /> {t.school.tabel.close}
        </button>
        <Button onClick={print}>
          <Printer size={16} /> {t.school.tabel.print}
        </Button>
      </div>

      <div className="mx-auto w-[210mm] max-w-full bg-white p-[15mm] text-slate-900 shadow-lg print:w-auto print:p-0 print:shadow-none">
        <header className="border-b-2 border-slate-800 pb-3 text-center">
          <p className="text-lg font-bold uppercase tracking-wide">{s.schoolName}</p>
          <h1 className="mt-1 text-base font-semibold uppercase tracking-widest">{t.school.tabel.documentTitle}</h1>
        </header>

        <section className="mt-5 grid grid-cols-2 gap-x-8 gap-y-1.5 text-sm">
          <Field label={t.school.tabel.student} value={s.student.fullName} />
          <Field label={t.school.profile.studentId} value={studentNumber(s.student.studentNumber)} />
          <Field label={t.school.tabel.dateOfBirth} value={s.student.dateOfBirth ? formatDate(s.student.dateOfBirth) : '—'} />
          <Field label={t.school.tabel.classLabel} value={s.className ?? '—'} />
          <Field label={t.school.tabel.academicYear} value={s.academicYearName} />
          <Field label={t.school.common.period} value={s.periodName ? s.periodName : t.school.tabel.fullYear} />
        </section>

        <table className="mt-6 w-full border-collapse text-sm">
          <thead>
            <tr>
              <th className="border border-slate-400 bg-slate-100 px-3 py-2 text-left font-semibold">{t.school.tabel.subject}</th>
              {s.periods.map((p) => (
                <th key={p.id} className="w-16 border border-slate-400 bg-slate-100 px-2 py-2 text-center font-semibold">
                  {p.name}
                </th>
              ))}
              <th className="w-20 border border-slate-400 bg-slate-100 px-2 py-2 text-center font-semibold">
                {t.school.tabel.finalColumn}
              </th>
            </tr>
          </thead>
          <tbody>
            {s.rows.map((row) => (
              <tr key={row.subjectName}>
                <td className="border border-slate-400 px-3 py-1.5">{row.subjectName}</td>
                {row.periods.map((value, i) => (
                  <td key={i} className="border border-slate-400 px-2 py-1.5 text-center">
                    {value ?? '—'}
                  </td>
                ))}
                <td className="border border-slate-400 px-2 py-1.5 text-center font-semibold">{row.final ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <p className="mt-4 text-sm">
          <span className="font-semibold">{t.school.tabel.overall}:</span>{' '}
          <span className={`rounded px-2 py-0.5 ring-1 ring-inset ${gradeTone(s.overall === 'excellent' ? 5 : s.overall === 'good' ? 4 : s.overall === 'satisfactory' ? 3 : s.overall === 'unsatisfactory' ? 2 : null)}`}>
            {overallLabel(t, s.overall)}
          </span>
        </p>

        <section className="mt-10 grid grid-cols-2 gap-8 text-sm">
          <Signature label={t.school.tabel.classTeacher} name={s.classTeacherName} />
          <Signature label={t.school.tabel.director} name={null} />
        </section>

        <footer className="mt-8 flex items-end justify-between border-t border-slate-300 pt-3 text-xs text-slate-500">
          <span>
            {t.school.tabel.documentNumber}: <span className="font-medium text-slate-700">{transcript.documentNumber}</span>
          </span>
          <span>
            {t.school.tabel.generatedOn}: {formatDate(transcript.createdAt.slice(0, 10))}
          </span>
        </footer>
      </div>
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <p>
      <span className="text-slate-500">{label}:</span> <span className="font-medium">{value}</span>
    </p>
  );
}

function Signature({ label, name }: { label: string; name: string | null }) {
  return (
    <div>
      <p className="text-slate-500">{label}</p>
      <div className="mt-6 border-b border-slate-400" />
      <p className="mt-1 text-xs text-slate-500">{name ?? ''}</p>
    </div>
  );
}
