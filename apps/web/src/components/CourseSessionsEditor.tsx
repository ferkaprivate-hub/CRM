import { Plus, Trash2 } from 'lucide-react';
import type { CourseSessionInput, RoomDto, Weekday } from '@edu/contracts';
import { Button } from '@/components/ui';
import { useI18n } from '@/i18n';

const DAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 7];

interface Props {
  value: CourseSessionInput[];
  onChange: (next: CourseSessionInput[]) => void;
  rooms: RoomDto[];
  /** The group's branch. Only its rooms are offered. */
  officeId: string | null;
}

/**
 * A group's weekly schedule, one row per lesson.
 *
 * The room is per row rather than per group because a group genuinely moves —
 * the lab on Monday, an ordinary classroom on Thursday — and the camera has to
 * follow the lesson rather than the group.
 *
 * Only the branch's own rooms are offered. A group taught in one building
 * cannot hold a lesson in another, and offering every room in the
 * organization is how somebody picks the right name in the wrong place. The
 * API refuses it too — this list is the convenience, not the rule.
 */
export function CourseSessionsEditor({ value, onChange, rooms, officeId }: Props) {
  const { t } = useI18n();
  const available = officeId ? rooms.filter((r) => r.officeId === officeId) : rooms;

  const patch = (index: number, change: Partial<CourseSessionInput>) =>
    onChange(value.map((row, i) => (i === index ? { ...row, ...change } : row)));

  const add = () => {
    // A new row copies the last one's times: a weekly schedule is usually the
    // same hour on several days, so the common case is one click and a day.
    const last = value[value.length - 1];
    onChange([
      ...value,
      {
        dayOfWeek: last ? (((last.dayOfWeek % 7) + 1) as Weekday) : 1,
        startTime: last?.startTime ?? '15:00',
        endTime: last?.endTime ?? '16:30',
        roomId: last?.roomId ?? null,
      },
    ]);
  };

  return (
    <div>
      <div className="flex items-baseline justify-between">
        <label className="text-sm font-medium text-slate-700">{t.groups.sessions}</label>
        <Button type="button" variant="secondary" size="sm" onClick={add}>
          <Plus size={14} /> {t.groups.addSession}
        </Button>
      </div>
      <p className="mt-1 text-xs text-slate-500">
        {t.groups.sessionsHint}
        {officeId ? ` ${t.groups.roomsInOffice}` : ` ${t.groups.chooseOfficeForRooms}`}
      </p>

      {value.length === 0 ? (
        <p className="mt-3 rounded-lg border border-dashed border-slate-300 px-3 py-4 text-center text-sm text-slate-400">
          {t.groups.noSessions}
        </p>
      ) : (
        <div className="mt-3 space-y-2">
          {value.map((row, index) => (
            <div key={index} className="flex flex-wrap items-end gap-2 rounded-lg border border-slate-200 p-2">
              <label className="min-w-[8rem] flex-1">
                <span className="mb-1 block text-xs text-slate-500">{t.groups.day}</span>
                <select
                  value={row.dayOfWeek}
                  onChange={(e) => patch(index, { dayOfWeek: Number(e.target.value) as Weekday })}
                  className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                >
                  {DAYS.map((day) => (
                    <option key={day} value={day}>
                      {t.school.weekdays[day]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="w-24">
                <span className="mb-1 block text-xs text-slate-500">{t.groups.from}</span>
                <input
                  type="time"
                  value={row.startTime}
                  onChange={(e) => patch(index, { startTime: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                />
              </label>

              <label className="w-24">
                <span className="mb-1 block text-xs text-slate-500">{t.groups.to}</span>
                <input
                  type="time"
                  value={row.endTime}
                  onChange={(e) => patch(index, { endTime: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                />
              </label>

              <label className="min-w-[9rem] flex-1">
                <span className="mb-1 block text-xs text-slate-500">{t.groups.room}</span>
                <select
                  value={row.roomId ?? ''}
                  onChange={(e) => patch(index, { roomId: e.target.value || null })}
                  className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                >
                  <option value="">{t.groups.noRoom}</option>
                  {available.map((room) => (
                    <option key={room.id} value={room.id}>
                      {room.name}
                      {room.hasCamera ? ' 🎥' : ''}
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                onClick={() => onChange(value.filter((_, i) => i !== index))}
                title={t.groups.removeSession}
                className="mb-0.5 rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600"
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
