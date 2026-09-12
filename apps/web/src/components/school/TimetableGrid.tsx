import type { LessonDto, TimeSlotDto, Weekday } from '@edu/contracts';
import { useI18n } from '@/i18n';
import { weekdayLabel } from '@/lib/school';

interface Props {
  slots: TimeSlotDto[];
  workingDays: Weekday[];
  lessons: LessonDto[];
  /** Shown inside each cell: the class for a teacher's timetable, else nothing. */
  showClass?: boolean;
  onEmptyClick?: (day: Weekday, slotId: string) => void;
  onLessonClick?: (lesson: LessonDto) => void;
}

/**
 * One week of a timetable: lesson times down the side, working days across.
 *
 * Both the class timetable and a teacher's own week are the same grid — a
 * teacher's simply carries lessons from several classes, so each cell names the
 * class as well as the subject.
 */
export function TimetableGrid({ slots, workingDays, lessons, showClass, onEmptyClick, onLessonClick }: Props) {
  const { t } = useI18n();
  const at = (day: Weekday, slotId: string) =>
    lessons.find((l) => l.dayOfWeek === day && l.timeSlotId === slotId) ?? null;

  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
      <table className="w-full min-w-[42rem] table-fixed">
        <thead>
          <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
            <th className="w-32 px-3 py-2.5">{t.school.schedule.time}</th>
            {workingDays.map((day) => (
              <th key={day} className="px-3 py-2.5">{weekdayLabel(t, day)}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {slots.map((slot) => (
            <tr key={slot.id}>
              <td className="px-3 py-2 align-top">
                <p className="text-sm font-medium text-slate-700">{slot.startTime}–{slot.endTime}</p>
                <p className="text-xs text-slate-400">
                  {t.school.timetableSetup.lessonNumber} {slot.lessonNumber}
                </p>
              </td>
              {workingDays.map((day) => {
                const lesson = at(day, slot.id);
                return (
                  <td key={day} className="px-2 py-2 align-top">
                    {lesson ? (
                      <button
                        type="button"
                        onClick={() => onLessonClick?.(lesson)}
                        disabled={!onLessonClick}
                        className={`w-full rounded-lg border border-sky-100 bg-sky-50/70 px-2.5 py-2 text-left transition ${
                          onLessonClick ? 'hover:border-sky-300 hover:bg-sky-50' : 'cursor-default'
                        }`}
                      >
                        <p className="truncate text-sm font-medium text-slate-900">{lesson.subjectName}</p>
                        <p className="truncate text-xs text-slate-500">
                          {showClass ? lesson.className : (lesson.teacherName ?? t.school.common.noTeacher)}
                          {lesson.room ? ` · ${lesson.room}` : ''}
                        </p>
                      </button>
                    ) : onEmptyClick ? (
                      <button
                        type="button"
                        onClick={() => onEmptyClick(day, slot.id)}
                        className="h-full w-full rounded-lg border border-dashed border-slate-200 px-2.5 py-3 text-xs text-slate-300 transition hover:border-sky-300 hover:text-sky-500"
                        data-print-hide
                      >
                        +
                      </button>
                    ) : (
                      <span className="block px-2.5 py-3 text-xs text-slate-300">—</span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
