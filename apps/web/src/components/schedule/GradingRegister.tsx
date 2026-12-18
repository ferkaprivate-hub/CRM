import { useId } from 'react';
import { X } from 'lucide-react';
import { canBeGraded, gradeLimit, PERCENT_LIMIT } from '@edu/core';
import { GRADE_TYPES, type AttendanceStatus, type GradeType, type LessonDetailDto } from '@edu/contracts';
import { useI18n } from '@/i18n';
import { overLimit, shownGrade, type GradeColumn, type GradeDraft } from '@/lib/grading';
import { attendanceLabel, attendanceTone, missed } from '@/lib/school';
import { ChargeToggle } from './ChargeToggle';
import { MarkButtons, MarkDetails, type Draft, type MarkRow } from './marks';

/**
 * The register of a lesson graded by at least one category: being filled in
 * (`GradingRegister`), and after saving (`GradedSummary`). A lesson without one
 * keeps the plain register of `AttendanceWindow`.
 *
 * One table for both shapes. From 640 px up it is a table with a column for
 * each category; on a phone its header becomes a card per category and each
 * student a block with their grade fields under the marks.
 */

const CELL = 'align-top sm:border-b sm:border-slate-100 sm:px-3 sm:py-2.5';

/** The name stays in sight when the table scrolls sideways. */
const NAME = `${CELL} sm:sticky sm:left-0 sm:z-[1] sm:min-w-[150px] sm:bg-white text-sm font-medium text-slate-900`;

/** Up to three columns fit the window, and then the header can stay in sight down a long group. */
const fits = (columns: number) => columns <= 3;

/** `relative`, so the texts for screen readers scroll with the table instead of widening the window. */
const wrapper = (columns: number) => `relative ${fits(columns) ? 'sm:max-lg:overflow-x-auto' : 'sm:overflow-x-auto'}`;

/** `top` is the height of the window's own header: a title and one line under it. */
const head = (columns: number, isName = false) =>
  `border-b border-slate-200 bg-slate-50 px-3 py-2.5 text-left align-top text-xs font-medium text-slate-500 ${
    fits(columns) ? `lg:sticky lg:top-[5.125rem] ${isName ? 'lg:z-[3]' : 'lg:z-[2]'}` : ''
  } ${isName ? 'sm:sticky sm:left-0 sm:z-[3]' : ''}`;

export function GradingRegister({
  detail,
  marks,
  onMarks,
  grades,
  columns,
  onGrades,
  onTakeOff,
}: {
  detail: LessonDetailDto;
  marks: Draft;
  onMarks: (next: Draft) => void;
  grades: GradeDraft;
  /** With the names and limits that apply now (`currentColumns`). */
  columns: GradeColumn[];
  onGrades: (next: GradeDraft) => void;
  onTakeOff: (column: GradeColumn) => void;
}) {
  const { t } = useI18n();
  const w = t.grading.window;

  const setMark = (studentId: string, change: Partial<MarkRow>) =>
    onMarks({ ...marks, [studentId]: { ...marks[studentId], ...change } });

  const setType = (categoryId: string, type: GradeType) =>
    onGrades({ ...grades, columns: grades.columns.map((c) => (c.categoryId === categoryId ? { ...c, type } : c)) });

  const setGrade = (column: GradeColumn, studentId: string, text: string) => {
    // Whole numbers only; the highest limit has four digits.
    if (!/^\d{0,4}$/.test(text)) return;
    const given = { ...grades.typed[column.categoryId] };
    if (text === '') delete given[studentId];
    else given[studentId] = { value: Number(text), unit: column.type };
    onGrades({ ...grades, typed: { ...grades.typed, [column.categoryId]: given } });
  };

  return (
    <div className={wrapper(columns.length)}>
      <table className="w-full border-separate border-spacing-0 max-sm:block">
        <thead className="max-sm:block">
          <tr className="max-sm:grid max-sm:gap-2 max-sm:pb-1 max-sm:pt-2">
            <th className={`${head(columns.length, true)} max-sm:hidden`}>{t.common.student}</th>
            <th className={`${head(columns.length)} max-sm:hidden`}>{t.school.attendance.title}</th>
            {columns.map((column) => (
              <th
                key={column.categoryId}
                className={`${head(columns.length)} max-sm:block max-sm:rounded-xl max-sm:border max-sm:pb-3 max-sm:pt-1`}
              >
                <div className="sm:w-[152px]">
                  <div className="flex items-start justify-between gap-2 max-sm:items-center">
                    <span className="min-w-0 text-sm font-semibold text-slate-900 [overflow-wrap:anywhere]">{column.name}</span>
                    <button
                      type="button"
                      aria-label={w.takeOff(column.name)}
                      title={w.takeOff(column.name)}
                      onClick={() => onTakeOff(column)}
                      className="-mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-500 transition hover:bg-slate-200 hover:text-rose-600 focus:outline-none focus:ring-2 focus:ring-sky-500 max-sm:-mr-2 max-sm:h-11 max-sm:w-11"
                    >
                      <X size={15} />
                    </button>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <div role="group" aria-label={w.typeOf(column.name)} className="inline-flex rounded-lg bg-slate-200 p-0.5">
                      {GRADE_TYPES.map((type) => (
                        <button
                          key={type}
                          type="button"
                          aria-pressed={column.type === type}
                          onClick={() => setType(column.categoryId, type)}
                          className={`rounded-md px-2.5 py-1 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-sky-500 max-sm:h-10 max-sm:min-w-[4.5rem] max-sm:text-sm ${
                            column.type === type ? 'bg-white text-sky-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {type === 'percent' ? t.grading.percent : t.grading.points}
                        </button>
                      ))}
                    </div>
                    <span className="whitespace-nowrap text-xs font-normal text-slate-500">
                      0–{column.type === 'percent' ? `${PERCENT_LIMIT}%` : t.grading.pointsOf(column.maxPoints)}
                    </span>
                  </div>
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="max-sm:block">
          {detail.students.map((student) => {
            const row = marks[student.studentId];
            if (!row) return null;
            const change = (next: Partial<MarkRow>) => setMark(student.studentId, next);
            return (
              <tr
                key={student.studentId}
                className="max-sm:grid max-sm:grid-cols-2 max-sm:gap-x-3 max-sm:gap-y-2 max-sm:border-b max-sm:border-slate-200 max-sm:py-3"
              >
                <td className={`${NAME} max-sm:col-span-2`}>
                  {/* One line stands level with the marks; a long name's second line stays close to it. */}
                  <p className="[overflow-wrap:anywhere] sm:py-1.5">{student.fullName}</p>
                </td>
                <td className={`${CELL} max-sm:col-span-2 sm:w-[186px] sm:min-w-[186px]`}>
                  <MarkButtons student={student.fullName} row={row} tall onChange={change} />
                  <div className="mt-1.5 space-y-1.5 empty:hidden max-sm:mt-2">
                    <MarkDetails detail={detail} student={student.fullName} row={row} tall onChange={change} />
                  </div>
                </td>
                {columns.map((column) =>
                  canBeGraded(row.status) ? (
                    <GradeCell
                      key={column.categoryId}
                      column={column}
                      student={student.fullName}
                      value={shownGrade(grades, column, student.studentId)}
                      onChange={(text) => setGrade(column, student.studentId, text)}
                    />
                  ) : (
                    <td key={column.categoryId} className={`${CELL} text-sm text-slate-500 max-sm:hidden sm:leading-8`}>
                      <NoGrade why={w.notAtLesson} />
                    </td>
                  ),
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** A dash that says why it is one. */
function NoGrade({ why }: { why: string }) {
  return (
    <span title={why} className="text-slate-500">
      <span aria-hidden>—</span>
      <span className="sr-only">{why}</span>
    </span>
  );
}

function GradeCell({
  column,
  student,
  value,
  onChange,
}: {
  column: GradeColumn;
  student: string;
  value: number | null;
  onChange: (text: string) => void;
}) {
  const { t } = useI18n();
  const errorId = useId();
  const over = overLimit(column, value);
  return (
    <td className={`${CELL} max-sm:min-w-0`}>
      {/* On a phone the field has no column above it to name it. */}
      <p aria-hidden className="mb-1 truncate text-xs text-slate-500 sm:hidden">
        {column.name}
      </p>
      <div className="flex items-center gap-2">
        <input
          value={value ?? ''}
          inputMode="numeric"
          autoComplete="off"
          onChange={(e) => onChange(e.target.value)}
          aria-label={`${student}: ${column.name}`}
          aria-invalid={over}
          aria-describedby={over ? errorId : undefined}
          className={`h-11 w-full min-w-0 rounded-lg border px-2.5 text-sm font-medium focus:outline-none focus:ring-1 sm:h-8 sm:w-[72px] ${
            over
              ? 'border-rose-500 bg-rose-50 text-rose-700 focus:border-rose-500 focus:ring-rose-500'
              : 'border-slate-300 bg-white text-slate-900 focus:border-sky-500 focus:ring-sky-500'
          }`}
        />
        <span className="shrink-0 whitespace-nowrap text-sm text-slate-500">
          {column.type === 'percent' ? '%' : `/ ${column.maxPoints}`}
        </span>
      </div>
      {over && (
        <p id={errorId} className="mt-1 text-xs text-rose-600">
          {t.grading.window.atMost(gradeLimit(column.type, column.maxPoints))}
        </p>
      )}
    </td>
  );
}

/** After saving: everyone who was marked, with their grades as they were given. */
export function GradedSummary({
  detail,
  onCharge,
  charging,
}: {
  detail: LessonDetailDto;
  onCharge: (studentId: string, charged: boolean) => void;
  charging: string | null;
}) {
  const { t } = useI18n();
  const w = t.grading.window;
  const grading = detail.grading ?? [];
  const daily = detail.billingType === 'daily';
  const valueOf = new Map(grading.map((c) => [c.categoryId, new Map(c.grades.map((g) => [g.studentId, g.value]))]));

  return (
    <div className={`mt-3 ${wrapper(grading.length)}`}>
      <table className="w-full border-separate border-spacing-0 max-sm:block">
        <thead className="max-sm:hidden">
          <tr>
            <th className={head(grading.length, true)}>{t.common.student}</th>
            <th className={head(grading.length)}>{t.school.attendance.title}</th>
            {grading.map((c) => (
              <th key={c.categoryId} className={`${head(grading.length)} min-w-[110px] [overflow-wrap:anywhere]`}>
                {c.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="max-sm:block max-sm:border-t max-sm:border-slate-200">
          {detail.students.map((student) => {
            if (student.status === null) return null;
            const status: AttendanceStatus = student.status;
            const graded = canBeGraded(status);
            return (
              <tr
                key={student.studentId}
                className="max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:gap-x-3 max-sm:gap-y-1.5 max-sm:border-b max-sm:border-slate-200 max-sm:py-3"
              >
                <td className={NAME}>
                  <p className="[overflow-wrap:anywhere]">{student.fullName}</p>
                </td>
                <td className={CELL}>
                  <div className="flex flex-wrap items-center gap-2 max-sm:max-w-[55vw] max-sm:justify-end">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${attendanceTone(status)}`}>
                      {attendanceLabel(t, status)}
                    </span>
                    {student.reason && <span className="text-xs text-slate-500 [overflow-wrap:anywhere]">{student.reason}</span>}
                    {daily && missed(status) && (
                      <ChargeToggle
                        charged={student.charged ?? status === 'absent'}
                        editable={detail.canCharge}
                        busy={charging === student.studentId}
                        onChange={(charged) => onCharge(student.studentId, charged)}
                      />
                    )}
                  </div>
                </td>
                {grading.map((c) => {
                  const value = valueOf.get(c.categoryId)?.get(student.studentId);
                  return (
                    <td
                      key={c.categoryId}
                      className={`${CELL} text-sm max-sm:col-span-2 ${
                        graded ? 'max-sm:flex max-sm:justify-between max-sm:gap-3' : 'max-sm:hidden'
                      }`}
                    >
                      <span className="min-w-0 text-slate-500 [overflow-wrap:anywhere] sm:hidden">{c.name}</span>
                      {value === undefined ? (
                        <NoGrade why={graded ? w.notGraded : w.notAtLesson} />
                      ) : (
                        <span className="whitespace-nowrap font-semibold text-slate-900">
                          {c.type === 'percent' ? `${value}%` : `${value} / ${c.maxPoints}`}
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
