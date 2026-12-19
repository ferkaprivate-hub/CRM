import type { AttendanceStatus, LessonDetailDto } from '@edu/contracts';
import { useI18n } from '@/i18n';
import { ATTENDANCE_VALUES, attendanceInitial, attendanceLabel, attendanceTone, defaultCharge, missed } from '@/lib/school';
import { ChargeToggle } from './ChargeToggle';

/** The marks of one student while a register is being filled in, shared by its two layouts. */

export interface MarkRow {
  status: AttendanceStatus;
  reason: string;
  charged: boolean | null;
}

/** By student id. */
export type Draft = Record<string, MarkRow>;

interface Props {
  student: string;
  row: MarkRow;
  /** The graded register gives a finger more room on a phone. */
  tall?: boolean;
  onChange: (change: Partial<MarkRow>) => void;
}

export function MarkButtons({ student, row, tall = false, onChange }: Props) {
  const { t } = useI18n();
  return (
    <div role="group" aria-label={student} className="flex gap-1.5">
      {ATTENDANCE_VALUES.map((status) => (
        <button
          key={status}
          type="button"
          title={attendanceLabel(t, status)}
          aria-pressed={row.status === status}
          onClick={() => onChange({ status, charged: defaultCharge(status) })}
          className={`h-8 min-w-[2.25rem] flex-1 rounded-lg px-2 text-xs font-semibold ring-1 ring-inset transition sm:flex-none ${
            tall ? 'max-sm:h-11' : ''
          } ${row.status === status ? attendanceTone(status) : 'text-slate-400 ring-slate-200 hover:bg-slate-50'}`}
        >
          {attendanceInitial(t, status)}
        </button>
      ))}
    </div>
  );
}

/** Everyone starts as "came"; only someone who did not has anything to explain. */
export function MarkDetails({ detail, student, row, tall = false, onChange }: Props & { detail: LessonDetailDto }) {
  const { t } = useI18n();
  return (
    <>
      {row.status !== 'present' && (
        <input
          value={row.reason}
          maxLength={300}
          onChange={(e) => onChange({ reason: e.target.value })}
          placeholder={t.school.attendance.reasonPlaceholder}
          aria-label={t.grading.window.reasonOf(student)}
          className={`w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500 ${
            tall ? 'max-sm:h-11' : ''
          }`}
        />
      )}
      {detail.billingType === 'daily' && missed(row.status) && row.charged !== null && (
        <ChargeToggle charged={row.charged} editable={detail.canCharge} onChange={(charged) => onChange({ charged })} />
      )}
    </>
  );
}
