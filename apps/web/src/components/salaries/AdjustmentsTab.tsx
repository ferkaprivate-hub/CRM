import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CircleMinus, CirclePlus } from 'lucide-react';
import { currentMonthKey } from '@edu/core';
import { ATTENDANCE_CLOSES_AT, type SalaryDetailDto } from '@edu/contracts';
import { ApiError } from '@/api/http';
import { MonthPicker } from '@/components/MonthPicker';
import { Button, Spinner } from '@/components/ui';
import { useI18n } from '@/i18n';
import { formatCurrency, formatDate, formatDateTime } from '@/lib/format';
import { useCan } from '@/lib/permissions';
import { isCapped, signed } from '@/lib/salaryParts';
import { useSalaryDetail } from '@/queries/salaries';
import { AdjustmentList, GiveAdjustmentModal, type Giving } from './Adjustments';
import { SalaryStatusBadge } from './SalaryParts';

/**
 * "KPI and penalties" on a centre teacher's page (the owner's design of
 * 2026-12-12): a month, what its pay is made of, the lessons whose attendance
 * was skipped, and everything given for it. It reads the same month the
 * Salaries page does, so the two cannot disagree.
 */
export function AdjustmentsTab({ teacherId, teacherName }: { teacherId: string; teacherName: string }) {
  const { t } = useI18n();
  const can = useCan();
  const [thisMonth] = useState(() => currentMonthKey('Asia/Tashkent'));
  const [month, setMonth] = useState(thisMonth);
  const [giving, setGiving] = useState<Giving | null>(null);
  const { data, isLoading, error } = useSalaryDetail(teacherId, month);

  // Kept while another month loads, so the arrow back stops where it should.
  const [first, setFirst] = useState<string>();
  useEffect(() => {
    if (data) setFirst(data.firstMonth);
  }, [data]);
  const latest = data?.today.slice(0, 7) ?? thisMonth;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="self-start">
          <MonthPicker
            value={month}
            onChange={setMonth}
            current={latest}
            min={first}
            max={latest}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        </div>
        {month === latest && (
          <span className="inline-flex items-center self-start rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-700 sm:self-auto">
            {t.salaries.running}
          </span>
        )}
        {can('salaries.pay') && (
          <div className="grid grid-cols-2 gap-2 sm:ml-auto sm:flex">
            <Button onClick={() => setGiving({ kind: 'kpi', lesson: null })}>
              <CirclePlus size={16} /> {t.salaries.adjustments.giveKpi}
            </Button>
            <Button variant="secondary" onClick={() => setGiving({ kind: 'penalty', lesson: null })}>
              <CircleMinus size={16} /> {t.salaries.adjustments.givePenalty}
            </Button>
          </div>
        )}
      </div>

      {isLoading ? (
        <Spinner />
      ) : error || !data ? (
        <p className="text-sm text-rose-600">{error instanceof ApiError ? error.message : t.salaries.saveFailed}</p>
      ) : (
        <MonthBody data={data} onPenalty={(giveFor) => setGiving(giveFor)} />
      )}

      <GiveAdjustmentModal
        giving={giving}
        onClose={() => setGiving(null)}
        teacherId={teacherId}
        teacherName={teacherName}
        month={month}
      />
    </div>
  );
}

function MonthBody({ data, onPenalty }: { data: SalaryDetailDto; onPenalty: (giving: Giving) => void }) {
  const { t } = useI18n();
  const can = useCan();
  const words = t.salaries.adjustments;
  const soFar = data.salary !== null && data.running ? (data.salaryType === 'monthly' ? t.salaries.wholeMonth : t.salaries.soFar) : null;

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label={words.salary} value={data.salary === null ? '—' : formatCurrency(data.salary)}>
          {data.salary === null ? t.status.noTariff : soFar}
        </Tile>
        <Tile label={words.kinds.kpi} value={data.kpi > 0 ? signed('kpi', data.kpi) : formatCurrency(0)} tone={data.kpi > 0 ? 'text-emerald-600' : undefined} />
        <Tile
          label={words.penalties}
          value={data.penalties > 0 ? signed('penalty', data.penalties) : formatCurrency(0)}
          tone={data.penalties > 0 ? 'text-rose-600' : undefined}
        />
        <Tile label={words.pay} value={data.total === null ? '—' : formatCurrency(data.total)}>
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
            <SalaryStatusBadge status={data.status} />
            {data.overpaid > 0 && <span className="text-violet-700">{formatCurrency(data.overpaid)}</span>}
          </span>
        </Tile>
      </div>

      {isCapped(data) && <Note>{words.capped}</Note>}
      {data.salary === null && (data.kpi > 0 || data.penalties > 0) && <Note>{words.noTariffNote}</Note>}

      <Section title={words.skippedTitle} hint={words.skippedHint(ATTENDANCE_CLOSES_AT)}>
        {data.skippedLessons.length === 0 ? (
          <p className="text-sm text-slate-500">{words.noSkipped}</p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {data.skippedLessons.map((lesson) => (
              <li key={lesson.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm text-slate-700">
                    <span className="font-medium text-slate-900">{formatDate(lesson.date)}</span>, {lesson.startTime}–{lesson.endTime}
                    {' · '}
                    <Link to={`/groups/${lesson.courseId}`} className="text-sky-700 hover:underline">{lesson.courseName}</Link>
                  </p>
                  <p className="text-xs text-slate-400">
                    {lesson.filledAt ? words.filledLater(formatDateTime(lesson.filledAt)) : words.notFilled}
                  </p>
                </div>
                {lesson.penalty ? (
                  <span className="inline-flex items-center rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700">
                    {words.lessonPenalty(formatCurrency(lesson.penalty.amount))}
                  </span>
                ) : (
                  can('salaries.pay') && (
                    <Button size="sm" variant="secondary" onClick={() => onPenalty({ kind: 'penalty', lesson })}>
                      <CircleMinus size={14} /> {words.givePenalty}
                    </Button>
                  )
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={words.givenTitle}>
        {data.adjustments.length === 0 ? (
          <p className="text-sm text-slate-500">{words.noneGiven}</p>
        ) : (
          <AdjustmentList adjustments={data.adjustments} />
        )}
      </Section>
    </>
  );
}

function Tile({ label, value, tone = 'text-slate-900', children }: { label: string; value: string; tone?: string; children?: ReactNode }) {
  return (
    <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-medium text-slate-400">{label}</p>
      <p className={`mt-1 break-words text-lg font-bold sm:text-xl ${tone}`}>{value}</p>
      {children && <div className="mt-1 text-xs text-slate-400">{children}</div>}
    </div>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{children}</p>;
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      {hint && <p className="mt-0.5 text-xs text-slate-400">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}
