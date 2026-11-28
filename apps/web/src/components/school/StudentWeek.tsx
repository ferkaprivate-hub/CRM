import { useState } from 'react';
import { Modal, Spinner } from '@/components/ui';
import type { WeekLessonDto, WeekMarkDto } from '@edu/contracts';
import { useI18n } from '@/i18n';
import { formatDayMonth } from '@/lib/format';
import { gradeTone, lessonTypeLabel } from '@/lib/school';
import { useStudentWeek } from '@/queries/school';
import { WeekTable } from './WeekTable';

function MarkBadge({ value }: { value: number }) {
  return (
    <span className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-semibold ring-1 ring-inset ${gradeTone(value)}`}>
      {value}
    </span>
  );
}

function Fact({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <div>
      <p className="text-xs font-medium text-slate-400">{label}</p>
      <p className="text-sm text-slate-900">{value}</p>
    </div>
  );
}

/**
 * A student's lessons by date, with the mark from each. A click says more about the
 * lesson and its marks; nothing is edited from here, which is the journal's job.
 */
export function StudentCalendarTab({ studentId }: { studentId: string }) {
  const { t } = useI18n();
  const [date, setDate] = useState<string | null>(null);
  const [lesson, setLesson] = useState<WeekLessonDto | null>(null);
  const { data: week, isLoading } = useStudentWeek(studentId, { date });

  if (isLoading || !week) return <Spinner />;

  if (week.minDate === null) {
    return (
      <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-400 shadow-sm">
        {t.school.week.noClass}
      </p>
    );
  }

  const markLine = (mark: WeekMarkDto) => [lessonTypeLabel(t, mark), mark.teacherName].filter(Boolean).join(' · ');

  return (
    <div className="space-y-4">
      <WeekTable
        week={week}
        onDate={setDate}
        renderLesson={(item) => (
          <button
            type="button"
            onClick={() => setLesson(item)}
            className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-left transition hover:border-sky-300 hover:bg-sky-50/50"
          >
            <span className="flex items-start justify-between gap-1.5">
              <span className={`min-w-0 truncate text-sm font-medium ${item.status === 'cancelled' ? 'text-slate-400 line-through' : 'text-slate-900'}`}>
                {item.subjectName}
              </span>
              {item.marks.length > 0 && (
                <span className="flex shrink-0 gap-1">
                  {item.marks.map((mark) => <MarkBadge key={mark.id} value={mark.value} />)}
                </span>
              )}
            </span>
            <span className="block truncate text-xs text-slate-500">{item.className}</span>
          </button>
        )}
      />

      {week.otherMarks.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-3 text-sm font-semibold text-slate-700">{t.school.week.otherMarks}</h3>
          <div className="divide-y divide-slate-100">
            {week.otherMarks.map((mark) => (
              <div key={mark.id} className="flex items-center gap-3 py-2">
                <MarkBadge value={mark.value} />
                <div className="min-w-0">
                  <p className="text-sm text-slate-900">{mark.subjectName} · {formatDayMonth(mark.date)}</p>
                  {mark.comment && <p className="text-xs text-slate-500">{mark.comment}</p>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <Modal open={lesson !== null} onClose={() => setLesson(null)} title={lesson?.subjectName ?? ''} size="sm">
        {lesson && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <Fact label={t.school.week.date} value={formatDayMonth(lesson.date)} />
              <Fact label={t.school.schedule.time} value={lesson.startTime && lesson.endTime ? `${lesson.startTime}–${lesson.endTime}` : null} />
              <Fact label={t.common.teacher} value={lesson.teacherName} />
              <Fact label={t.school.week.lessonType} value={lessonTypeLabel(t, lesson) || null} />
              <Fact label={t.school.schedule.room} value={lesson.room} />
              <Fact label={t.school.week.topic} value={lesson.topic} />
            </div>
            <div className="border-t border-slate-100 pt-4">
              <p className="mb-2 text-xs font-medium text-slate-400">{t.school.week.marks}</p>
              {lesson.marks.length === 0 ? (
                <p className="text-sm text-slate-500">{t.school.week.noMark}</p>
              ) : (
                <div className="space-y-3">
                  {lesson.marks.map((mark) => (
                    <div key={mark.id} className="flex items-start gap-3">
                      <MarkBadge value={mark.value} />
                      <div className="min-w-0">
                        <p className="text-sm text-slate-700">{markLine(mark)}</p>
                        {mark.comment && <p className="mt-0.5 text-sm text-slate-500">{mark.comment}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
