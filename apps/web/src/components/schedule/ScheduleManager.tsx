import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, CalendarCog, ChevronLeft, ChevronRight, Info, Lock, Pencil, Plus, Trash2 } from 'lucide-react';
import { addMonths } from '@edu/core';
import type { CalendarLessonDto, CourseDto, ScheduleDto, ScheduleStatus } from '@edu/contracts';
import { schedulesApi } from '@/api/schedules';
import { ApiError } from '@/api/http';
import { Badge, Button, Modal, Spinner } from '@/components/ui';
import { useI18n, type Dictionary } from '@/i18n';
import { formatDayMonth, formatMonth } from '@/lib/format';
import { dateRange, dotClass, roomsOf, scheduleSubtitle, scheduleTitle, weekdayOf } from '@/lib/schedule';
import { shortDay } from '@/lib/sessions';
import { useRefresh, useRooms, useTeachers } from '@/queries/hooks';
import { SCHEDULE_KEYS } from '@/queries/keys';
import { useCalendar, useSchedules } from '@/queries/schedules';
import { ChangeScheduleForm, MoveLessonForm, ScheduleForm } from './ScheduleForms';
import { ask } from '@/lib/feedback';
import { phoneCardLabels } from '@/lib/phoneCards';

export type ManagerIntent = { kind: 'list' } | { kind: 'add' } | { kind: 'move'; lesson: CalendarLessonDto };

type View =
  | { kind: 'empty' }
  | { kind: 'detail'; id: string }
  | { kind: 'add' }
  | { kind: 'edit'; id: string }
  | { kind: 'change'; id: string }
  | { kind: 'move'; lesson: CalendarLessonDto };

const STATUS_BADGE: Record<ScheduleStatus, string> = { running: 'active', upcoming: 'pending', ended: 'inactive' };

function StatusBadge({ status }: { status: ScheduleStatus }) {
  const { t } = useI18n();
  return <Badge status={STATUS_BADGE[status]} label={t.schedules.status[status]} />;
}

function RailCard({ schedule, selected, onSelect }: { schedule: ScheduleDto; selected: boolean; onSelect: () => void }) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`w-full rounded-xl border p-3 text-left transition ${
        selected ? 'border-sky-500 bg-sky-50' : 'border-slate-200 bg-white hover:bg-slate-50'
      }`}
    >
      <span className="flex items-center gap-2">
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${schedule.status === 'ended' ? 'bg-slate-400' : dotClass(schedule.color)}`} />
        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-900">{scheduleTitle(t, schedule.slots)}</span>
        {schedule.status === 'upcoming' && <StatusBadge status="upcoming" />}
      </span>
      {scheduleSubtitle(schedule) && <span className="mt-1 block truncate text-xs text-slate-600">{scheduleSubtitle(schedule)}</span>}
      <span className="mt-0.5 block text-xs text-slate-500">{dateRange(t, schedule)}</span>
      {schedule.status === 'running' && (
        <span className="mt-1 block text-xs font-medium text-slate-600">
          {t.schedules.heldOf(schedule.heldCount, schedule.lessonCount)}
        </span>
      )}
    </button>
  );
}

function lessonChip(t: Dictionary, lesson: CalendarLessonDto): { label: string; tone: string } {
  if (lesson.state === 'taken' && lesson.attendance) {
    const came = lesson.attendance.present + lesson.attendance.late;
    const all = lesson.attendance.absent + lesson.attendance.excused === 0;
    return {
      label: `${came}/${lesson.attendance.total}`,
      tone: all ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/20' : 'bg-amber-50 text-amber-700 ring-amber-600/20',
    };
  }
  if (lesson.state === 'notTaken') return { label: t.schedules.notTaken, tone: 'bg-rose-50 text-rose-700 ring-rose-600/20' };
  if (lesson.state === 'today') return { label: t.schedules.today, tone: 'bg-sky-50 text-sky-700 ring-sky-600/20' };
  if (lesson.state === 'unrecorded') return { label: '—', tone: 'text-slate-400 ring-transparent' };
  return { label: t.schedules.upcoming, tone: 'bg-slate-100 text-slate-600 ring-slate-500/20' };
}

/** The opening month: today's if the schedule covers it, else the nearest end of it. */
function monthFor(schedule: ScheduleDto, today: string): string {
  const now = today.slice(0, 7);
  const first = schedule.startDate.slice(0, 7);
  const last = schedule.endDate?.slice(0, 7);
  if (now < first) return first;
  if (last && now > last) return last < first ? first : last;
  return now;
}

function ScheduleDetail({
  course,
  schedule,
  today,
  onEdit,
  onChange,
  onMove,
  onDeleted,
}: {
  course: CourseDto;
  schedule: ScheduleDto;
  today: string;
  onEdit: () => void;
  onChange: () => void;
  onMove: (lesson: CalendarLessonDto) => void;
  onDeleted: () => void;
}) {
  const { t } = useI18n();
  const refresh = useRefresh(SCHEDULE_KEYS);
  const [month, setMonth] = useState(() => monthFor(schedule, today));
  const { data, isLoading } = useCalendar(course.id, month);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMonth(monthFor(schedule, today));
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a different schedule starts over; a refetch of this one does not
  }, [schedule.id]);

  const lessons = (data?.lessons ?? []).filter((lesson) => lesson.scheduleId === schedule.id);
  const remove = async () => {
    if (!(await ask({ message: t.schedules.confirmDelete, action: 'delete' }))) return;
    try {
      await schedulesApi.remove(course.id, schedule.id);
      await refresh();
      onDeleted();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.schedules.saveFailed);
    }
  };

  return (
    <div className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`h-3 w-3 shrink-0 rounded-full ${schedule.status === 'ended' ? 'bg-slate-400' : dotClass(schedule.color)}`} />
            <h3 className="text-lg font-semibold text-slate-900">{scheduleTitle(t, schedule.slots)}</h3>
            <StatusBadge status={schedule.status} />
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {[schedule.teacherName, roomsOf(schedule.slots), dateRange(t, schedule)].filter(Boolean).join(' · ')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {schedule.status === 'upcoming' && (
            <Button onClick={onEdit}>
              <Pencil size={15} /> {t.common.edit}
            </Button>
          )}
          {schedule.status === 'running' && (
            <Button variant="secondary" onClick={onChange}>
              <CalendarCog size={15} /> {t.schedules.change.title}
            </Button>
          )}
          {schedule.deletable && (
            <Button variant="secondary" onClick={() => void remove()}>
              <Trash2 size={15} /> {t.common.delete}
            </Button>
          )}
        </div>
      </div>

      {error && <p className="mt-3 text-sm text-rose-600">{error}</p>}

      {schedule.status === 'upcoming' && (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-sky-50 p-3 text-sm text-sky-700">
          <Info size={16} className="mt-0.5 shrink-0" /> {t.schedules.notStartedNote}
        </p>
      )}

      <div className="mt-4 flex items-center gap-2">
        <button
          type="button"
          aria-label={t.schedules.previousMonth}
          disabled={Boolean(data?.firstMonth) && month <= (data?.firstMonth as string)}
          onClick={() => setMonth(addMonths(month, -1))}
          className="rounded-lg border border-slate-200 p-1 text-slate-500 transition hover:bg-slate-50 disabled:opacity-30"
        >
          <ChevronLeft size={16} />
        </button>
        <p className="min-w-[8rem] text-center text-sm font-semibold text-slate-900">{formatMonth(month)}</p>
        <button
          type="button"
          aria-label={t.schedules.nextMonth}
          disabled={Boolean(data?.lastMonth) && month >= (data?.lastMonth as string)}
          onClick={() => setMonth(addMonths(month, 1))}
          className="rounded-lg border border-slate-200 p-1 text-slate-500 transition hover:bg-slate-50 disabled:opacity-30"
        >
          <ChevronRight size={16} />
        </button>
      </div>

      <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200">
        {isLoading ? (
          <Spinner />
        ) : lessons.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">{t.schedules.noLessonsInMonth}</p>
        ) : (
          <table className="w-full min-w-[32rem] phone-cards" style={phoneCardLabels([t.schedules.table.date, t.schedules.table.time, t.schedules.table.room, t.schedules.table.attendance, null])}>
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="px-4 py-2.5">{t.schedules.table.date}</th>
                <th className="px-4 py-2.5">{t.schedules.table.time}</th>
                <th className="px-4 py-2.5">{t.schedules.table.room}</th>
                <th className="px-4 py-2.5">{t.schedules.table.attendance}</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lessons.map((lesson) => {
                const chip = lessonChip(t, lesson);
                const isToday = lesson.date === today;
                const taken = lesson.state === 'taken';
                const canMove =
                  !taken && (schedule.status === 'running' || (schedule.status === 'ended' && lesson.date >= today));
                return (
                  <tr key={`${lesson.sessionId}|${lesson.originalDate}`} className={isToday ? 'bg-sky-50' : ''}>
                    <td data-phone="title" className="px-4 py-2.5 text-sm text-slate-900">
                      {shortDay(t, weekdayOf(lesson.date))}, {formatDayMonth(lesson.date)}
                      {lesson.originalDate !== lesson.date && (
                        <span className="ml-2 text-xs text-violet-700">{t.schedules.movedFromShort(formatDayMonth(lesson.originalDate))}</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-sm text-slate-600">{lesson.startTime}–{lesson.endTime}</td>
                    <td className="px-4 py-2.5 text-sm text-slate-600">{lesson.roomName ?? '—'}</td>
                    <td className="px-4 py-2.5">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${chip.tone}`}>{chip.label}</span>
                        {lesson.moved && (
                          <span className="rounded-full bg-violet-50 px-2.5 py-0.5 text-xs font-medium text-violet-700 ring-1 ring-inset ring-violet-600/20">
                            {t.schedules.moved}
                          </span>
                        )}
                      </span>
                    </td>
                    <td data-phone="actions" className="px-4 py-2 text-right">
                      {taken ? (
                        <Lock size={15} className="ml-auto text-slate-400" aria-label={t.schedules.window.locked} />
                      ) : canMove ? (
                        <Button variant="secondary" size="sm" onClick={() => onMove(lesson)}>
                          <ArrowRight size={14} /> {t.schedules.moveShort}
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

interface Props {
  course: CourseDto;
  intent: ManagerIntent;
  onClose: () => void;
}

/**
 * The big window: every schedule on the left, what can be done with the chosen
 * one on the right. Each action opens in this same window, so nobody loses their
 * place. On a phone the list and the chosen schedule take turns on the screen.
 */
export function ScheduleManager({ course, intent, onClose }: Props) {
  const { t } = useI18n();
  const { data, isLoading } = useSchedules(course.id);
  const { data: teacherData } = useTeachers({ pageSize: 200 });
  const { data: roomData } = useRooms({ pageSize: 200 });
  const teachers = (teacherData?.items ?? []).filter((teacher) => teacher.status === 'active');
  const rooms = (roomData?.items ?? []).filter((room) => room.isActive);

  const [view, setView] = useState<View>(() =>
    intent.kind === 'add' ? { kind: 'add' } : intent.kind === 'move' ? { kind: 'move', lesson: intent.lesson } : { kind: 'empty' },
  );
  // On a phone, whether the list is what is showing.
  const [railOpen, setRailOpen] = useState(intent.kind === 'list');

  const schedules = data?.schedules ?? [];
  const today = data?.today ?? '';
  const groups: { key: ScheduleStatus; items: ScheduleDto[] }[] = [
    { key: 'running', items: schedules.filter((s) => s.status === 'running') },
    { key: 'upcoming', items: schedules.filter((s) => s.status === 'upcoming') },
    { key: 'ended', items: schedules.filter((s) => s.status === 'ended').reverse() },
  ];

  // The first schedule worth looking at, or the add form if there is none.
  useEffect(() => {
    if (!data || view.kind !== 'empty') return;
    const first = groups.find((g) => g.items.length > 0)?.items[0];
    setView(first ? { kind: 'detail', id: first.id } : { kind: 'add' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the list first arrives
  }, [data, view.kind]);

  const open = (next: View) => {
    setView(next);
    setRailOpen(false);
  };
  const find = (id: string) => schedules.find((s) => s.id === id) ?? null;
  const selectedId =
    view.kind === 'detail' || view.kind === 'edit' || view.kind === 'change'
      ? view.id
      : view.kind === 'move'
        ? view.lesson.scheduleId
        : null;
  const toList = () => (selectedId ? open({ kind: 'detail', id: selectedId }) : setView({ kind: 'empty' }));

  const main = () => {
    if (isLoading || !data) return <Spinner />;
    const common = { course, teachers, rooms };
    switch (view.kind) {
      case 'add':
        return (
          <ScheduleForm
            {...common}
            editing={null}
            today={today}
            onBack={schedules.length ? () => setView({ kind: 'empty' }) : onClose}
            onSaved={(saved) => open({ kind: 'detail', id: saved.id })}
          />
        );
      case 'edit': {
        const schedule = find(view.id);
        return schedule ? (
          <ScheduleForm {...common} editing={schedule} today={today} onBack={toList} onSaved={(saved) => open({ kind: 'detail', id: saved.id })} />
        ) : null;
      }
      case 'change': {
        const schedule = find(view.id);
        return schedule ? (
          <ChangeScheduleForm {...common} schedule={schedule} today={today} onBack={toList} onSaved={(saved) => open({ kind: 'detail', id: saved.id })} />
        ) : null;
      }
      case 'move':
        return <MoveLessonForm {...common} lesson={view.lesson} onBack={toList} onSaved={toList} />;
      case 'detail': {
        const schedule = find(view.id);
        return schedule ? (
          <ScheduleDetail
            course={course}
            schedule={schedule}
            today={today}
            onEdit={() => open({ kind: 'edit', id: schedule.id })}
            onChange={() => open({ kind: 'change', id: schedule.id })}
            onMove={(lesson) => open({ kind: 'move', lesson })}
            onDeleted={() => setView({ kind: 'empty' })}
          />
        ) : null;
      }
      default:
        return null;
    }
  };

  return (
    <Modal open onClose={onClose} title={t.schedules.manage} subtitle={course.name} size="full">
      <div className="flex h-full min-h-0">
        <div className={`w-full shrink-0 overflow-y-auto border-slate-200 p-4 md:block md:w-80 md:border-r ${railOpen ? 'block' : 'hidden'}`}>
          <Button className="w-full" onClick={() => open({ kind: 'add' })}>
            <Plus size={16} /> {t.schedules.add}
          </Button>
          {groups.map(
            (group) =>
              group.items.length > 0 && (
                <div key={group.key} className="mt-4">
                  <p className="mb-2 text-xs font-medium text-slate-500">
                    {t.schedules.groups[group.key]} ({group.items.length})
                  </p>
                  <div className="space-y-2">
                    {group.items.map((schedule) => (
                      <RailCard
                        key={schedule.id}
                        schedule={schedule}
                        selected={selectedId === schedule.id}
                        onSelect={() => open({ kind: 'detail', id: schedule.id })}
                      />
                    ))}
                  </div>
                </div>
              ),
          )}
        </div>
        <div className={`min-w-0 flex-1 overflow-y-auto md:block ${railOpen ? 'hidden' : 'block'}`}>
          <button
            type="button"
            onClick={() => setRailOpen(true)}
            className="flex w-full items-center gap-1.5 border-b border-slate-100 px-5 py-2.5 text-sm text-slate-500 md:hidden"
          >
            <ArrowLeft size={15} /> {t.schedules.allSchedules}
          </button>
          {main()}
        </div>
      </div>
    </Modal>
  );
}
