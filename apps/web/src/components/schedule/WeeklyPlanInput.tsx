import { useState } from 'react';
import type { CourseSessionInput, RoomDto, Weekday } from '@edu/contracts';
import { CourseSessionsEditor } from '@/components/CourseSessionsEditor';
import { Input, Select } from '@/components/ui';
import { useI18n } from '@/i18n';
import { weekdayLabel } from '@/lib/school';
import { shortDay } from '@/lib/sessions';

const DAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 7];

interface Plan {
  days: Weekday[];
  startTime: string;
  endTime: string;
  roomId: string | null;
}

/** The slots as one set of days, one time and one room, or null if they differ. */
function planOf(slots: CourseSessionInput[]): Plan | null {
  const first = slots[0];
  if (!first) return { days: [], startTime: '', endTime: '', roomId: null };
  const days = slots.map((slot) => slot.dayOfWeek);
  const alike = slots.every(
    (slot) =>
      slot.startTime === first.startTime &&
      slot.endTime === first.endTime &&
      (slot.roomId ?? null) === (first.roomId ?? null),
  );
  if (!alike || new Set(days).size !== days.length) return null;
  return { days, startTime: first.startTime, endTime: first.endTime, roomId: first.roomId ?? null };
}

const slotsOf = (plan: Plan): CourseSessionInput[] =>
  [...plan.days]
    .sort((a, b) => a - b)
    .map((dayOfWeek) => ({ dayOfWeek, startTime: plan.startTime, endTime: plan.endTime, roomId: plan.roomId }));

interface Props {
  value: CourseSessionInput[];
  onChange: (next: CourseSessionInput[]) => void;
  rooms: RoomDto[];
  /** The group's branch. Only its rooms are offered. */
  officeId: string | null;
}

/**
 * A schedule's week: which days, what time, which room. An exception is one
 * lesson moved afterwards, and a different pattern is another schedule.
 *
 * A schedule that already differs from day to day, as a group converted from the
 * old weekly list can, keeps the row-by-row editor, since one time and one room
 * cannot say what it holds.
 */
export function WeeklyPlanInput({ value, onChange, rooms, officeId }: Props) {
  const { t } = useI18n();
  const [plan, setPlan] = useState(() => planOf(value));

  if (!plan) return <CourseSessionsEditor value={value} onChange={onChange} rooms={rooms} officeId={officeId} />;

  const available = officeId ? rooms.filter((room) => room.officeId === officeId) : rooms;
  const change = (next: Partial<Plan>) => {
    const updated = { ...plan, ...next };
    setPlan(updated);
    onChange(slotsOf(updated));
  };
  const toggle = (day: Weekday) =>
    change({ days: plan.days.includes(day) ? plan.days.filter((d) => d !== day) : [...plan.days, day] });

  return (
    <div className="space-y-4">
      <div>
        <p className="mb-1.5 text-sm font-medium text-slate-700">{t.schedules.weekdays}</p>
        <div className="grid grid-cols-7 gap-1.5">
          {DAYS.map((day) => {
            const on = plan.days.includes(day);
            return (
              <button
                key={day}
                type="button"
                title={weekdayLabel(t, day)}
                aria-pressed={on}
                onClick={() => toggle(day)}
                className={`rounded-lg border py-2 text-sm font-medium transition ${
                  on ? 'border-sky-600 bg-sky-600 text-white' : 'border-slate-300 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {shortDay(t, day)}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,2fr)]">
        <Input label={t.groups.from} type="time" value={plan.startTime} onChange={(e) => change({ startTime: e.target.value })} />
        <Input label={t.groups.to} type="time" value={plan.endTime} onChange={(e) => change({ endTime: e.target.value })} />
        <div className="col-span-2 sm:col-span-1">
          <Select label={t.groups.room} value={plan.roomId ?? ''} onChange={(e) => change({ roomId: e.target.value || null })}>
            <option value="">{t.groups.noRoom}</option>
            {available.map((room) => (
              <option key={room.id} value={room.id}>
                {room.name}
                {room.hasCamera ? ' 🎥' : ''}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <p className="text-xs text-slate-500">{available.length === 0 ? t.schedules.noRoomsYet : t.schedules.planHint}</p>
    </div>
  );
}
