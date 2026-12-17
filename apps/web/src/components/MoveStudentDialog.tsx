import { type ReactNode, useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { currentDate } from '@edu/core';
import type { CourseDto, EnrollmentDto, MoveStudentInput, MoveStudentPreviewDto, StudentDiscountDto } from '@edu/contracts';
import { ArrowRight, Gift } from 'lucide-react';
import { enrollmentsApi } from '@/api/resources';
import { ApiError } from '@/api/http';
import { Button, Input, Modal, Select } from '@/components/ui';
import { GroupFullNote } from '@/components/GroupFullNote';
import { useI18n } from '@/i18n';
import { formatCurrency, formatDate, formatMonth } from '@/lib/format';
import { useCourses, useEnrollments, useRefresh } from '@/queries/hooks';
import { FINANCE_KEYS, qk } from '@/queries/keys';

const errorText = (error: unknown): string | null => (error instanceof ApiError ? error.message : null);

/**
 * "Move to another group" (course centres, work item #23): the last day here,
 * the new group, which discounts and own fee come along, and what the move
 * does with the money, from `POST /enrollments/:id/move/preview` as the person
 * fills it in. The server refuses what it must (a marked lesson after the
 * last day, an ended group…) in the reader's language, shown here.
 */
export function MoveStudentDialog({
  enrollment,
  course,
  discounts,
  onClose,
}: {
  enrollment: EnrollmentDto;
  course: Pick<CourseDto, 'id' | 'name' | 'monthlyFee'>;
  /** His discounts in this group. */
  discounts: StudentDiscountDto[];
  onClose: () => void;
}) {
  const { t } = useI18n();
  const refresh = useRefresh(FINANCE_KEYS);
  const [today] = useState(() => currentDate('Asia/Tashkent'));
  const [lastDay, setLastDay] = useState(today);
  const [courseId, setCourseId] = useState('');
  const [discountIds, setDiscountIds] = useState<string[]>(() => discounts.map((d) => d.id));
  const [keepOwnFee, setKeepOwnFee] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const { data: courseData } = useCourses({ pageSize: 100 });
  const { data: hisData } = useEnrollments({ studentId: enrollment.studentId, status: 'active', pageSize: 100 });
  // Offered only once his other groups are known, so a group he is already in never shows.
  const listed = Boolean(courseData && hisData);
  const groups = useMemo(() => {
    if (!courseData || !hisData) return [];
    const his = new Set(hisData.items.map((e) => e.courseId));
    return courseData.items
      .filter((c) => c.id !== course.id && c.phase !== 'ended' && !his.has(c.id))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [courseData, hisData, course.id]);
  const target = groups.find((c) => c.id === courseId);

  const input: MoveStudentInput = { lastDay, courseId, discountIds, keepOwnFee };
  const ready = Boolean(lastDay && courseId);
  const preview = useQuery({
    queryKey: qk.enrollments.movePreview(enrollment.id, { ...input }),
    queryFn: () => enrollmentsApi.movePreview(enrollment.id, input),
    enabled: ready,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    placeholderData: keepPreviousData,
  });
  const sums = ready && !preview.isError ? preview.data : undefined;
  const ownFee = enrollment.individualMonthlyFee;

  const toggle = (id: string) =>
    setDiscountIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  const submit = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      await enrollmentsApi.move(enrollment.id, input);
      refresh();
      onClose();
    } catch (err) {
      setSaveError(errorText(err) ?? t.groupDetail.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={t.moveStudent.title} subtitle={enrollment.studentName} size="md">
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label={t.moveStudent.lastDay}
            type="date"
            required
            min={enrollment.enrollmentDate}
            max={today}
            value={lastDay}
            onChange={(e) => setLastDay(e.target.value)}
            hint={t.moveStudent.lastDayHint}
          />
          <div>
            <Select label={t.moveStudent.newGroup} value={courseId} onChange={(e) => setCourseId(e.target.value)}>
              <option value="">{t.moveStudent.chooseGroup}</option>
              {groups.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} — {formatCurrency(Number(c.monthlyFee))}
                </option>
              ))}
            </Select>
            {listed && groups.length === 0 && <p className="mt-1 text-xs text-slate-500">{t.moveStudent.noGroups}</p>}
            {sums && <p className="mt-1 text-xs text-slate-500">{t.moveStudent.startsOn(formatDate(sums.startDate))}</p>}
          </div>
        </div>

        <GroupFullNote course={target} />

        {(discounts.length > 0 || ownFee !== null) && (
          <fieldset className="space-y-2">
            <legend className="mb-1 text-sm font-medium text-slate-700">{t.moveStudent.takeAlong}</legend>
            {discounts.map((d) => (
              <label key={d.id} className="flex items-start gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={discountIds.includes(d.id)}
                  onChange={() => toggle(d.id)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                <span className="inline-flex flex-wrap items-center gap-1">
                  <Gift size={12} className="text-amber-500" />
                  {d.discountName} — {d.discountType === 'percent' ? `${d.discountValue}%` : formatCurrency(d.discountValue)}
                  {d.applyTo === 'specific_month' && d.targetMonth && <span className="text-slate-500">({formatMonth(d.targetMonth.slice(0, 7))})</span>}
                </span>
              </label>
            ))}
            {ownFee !== null && (
              <label className="flex items-start gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={keepOwnFee}
                  onChange={(e) => setKeepOwnFee(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                <span>{t.moveStudent.ownFee(formatCurrency(ownFee))}</span>
              </label>
            )}
          </fieldset>
        )}

        {ready && preview.isError && (
          <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">
            {errorText(preview.error) ?? t.groupDetail.saveFailed}
          </p>
        )}
        {ready && !sums && !preview.isError && (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-sky-600" /> {t.moveStudent.working}
          </div>
        )}
        {sums && <Sums sums={sums} />}

        {saveError && <p className="text-sm text-rose-600">{saveError}</p>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
          <Button variant="secondary" onClick={onClose}>{t.common.cancel}</Button>
          <Button onClick={submit} disabled={saving || !sums || preview.isFetching}>
            {saving ? t.moveStudent.submitting : t.moveStudent.confirm}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/** What the move does with the money, as the server worked it out. */
function Sums({ sums }: { sums: MoveStudentPreviewDto }) {
  const { t } = useI18n();
  const lessons = (l: MoveStudentPreviewDto['oldLessons']) => (l ? ` · ${t.timeline.lessons(l.counted, l.total)}` : '');
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 p-3 sm:p-4">
      <Line
        label={t.moveStudent.stays(sums.fromCourseName)}
        hint={`${formatMonth(sums.month)}${lessons(sums.oldLessons)} · ${t.moveStudent.staysHint(formatCurrency(sums.oldPaid))}`}
        value={formatCurrency(sums.oldShare)}
      />
      <Line
        label={
          <span className="inline-flex items-center gap-1">
            <ArrowRight size={14} className="text-sky-600" /> {t.moveStudent.moving}
          </span>
        }
        hint={t.moveStudent.movingHint}
        value={formatCurrency(sums.moving)}
        strong
      />
      <Line
        label={t.moveStudent.newCharge(formatMonth(sums.newMonth))}
        hint={`${sums.toCourseName}${lessons(sums.newLessons)}`}
        value={formatCurrency(sums.newCharge)}
      />

      <div>
        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{t.moveStudent.months}</p>
        <ul className="divide-y divide-slate-100 text-sm">
          {sums.months.map((m) => (
            <li key={m.monthKey} className="flex flex-wrap items-baseline justify-between gap-x-3 py-1.5">
              <span className="text-slate-700">{formatMonth(m.monthKey)}</span>
              <span className="text-slate-600">
                {t.moveStudent.paidOf(formatCurrency(m.paid), formatCurrency(m.cost))}
                {m.owed > 0 && <span className="ml-2 text-rose-600">−{formatCurrency(m.owed)}</span>}
                {m.overpaid > 0 && <span className="ml-2 text-emerald-700">{t.moveStudent.overpaid(formatCurrency(m.overpaid))}</span>}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-1 border-t border-slate-100 pt-3">
        {sums.owed > 0 ? (
          <Line label={t.moveStudent.owes} value={formatCurrency(sums.owed)} tone="text-rose-700" strong />
        ) : (
          <p className="text-sm font-medium text-emerald-700">{t.moveStudent.nothingOwed}</p>
        )}
        {sums.leftOver > 0 && <Line label={t.moveStudent.leftOver} value={formatCurrency(sums.leftOver)} />}
        <p className="text-xs text-slate-500">{t.moveStudent.oldDebts}</p>
      </div>
    </div>
  );
}

function Line({
  label,
  hint,
  value,
  strong = false,
  tone = 'text-slate-900',
}: {
  label: ReactNode;
  hint?: string;
  value: string;
  strong?: boolean;
  tone?: string;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm text-slate-700">{label}</p>
        {hint && <p className="text-xs text-slate-500">{hint}</p>}
      </div>
      <span className={`shrink-0 whitespace-nowrap text-sm ${strong ? 'font-semibold' : 'font-medium'} ${tone}`}>{value}</span>
    </div>
  );
}
