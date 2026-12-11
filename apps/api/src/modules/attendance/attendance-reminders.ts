import {
  ATTENDANCE_CLOSES_AT,
  ATTENDANCE_EVENING_AT,
  ATTENDANCE_REMIND_AFTER_MINUTES,
  type DateOnly,
} from '@edu/contracts';
import { addMinutes, attendanceClosesAt, closesWithDay } from '../schedules/attendance-close';
import type { DayLesson } from './attendance-day.service';

/** A reminder due to one teacher now, and the stamps it settles. */
export interface DueReminder {
  teacherId: string;
  kind: 'lesson' | 'day' | 'evening';
  /** The stamp written once it went out (a lesson reminder settles one per lesson). */
  keys: string[];
  /** The lessons it lists: untaken ones. Empty only for an evening notice when all are taken. */
  lessons: DayLesson[];
  /** Until when they can be taken, `HH:MM`. */
  closesAt: string;
}

export const lessonKey = (l: { sessionId: string; originalDate: DateOnly }) => `lesson:${l.sessionId}:${l.originalDate}`;
export const dayKey = (teacherId: string, date: DateOnly) => `day:${teacherId}:${date}`;
export const eveningKey = (teacherId: string, date: DateOnly) => `evening:${teacherId}:${date}`;

const byTime = (a: DayLesson, b: DayLesson) =>
  a.startTime.localeCompare(b.startTime) || a.courseName.localeCompare(b.courseName);

/**
 * Which reminders are due now (the owner's decisions of 2026-12-12). Pure:
 * today's lessons, the time `HH:MM`, and what has already gone out.
 *
 * 1. A lesson's reminder, ten minutes after it ends while it is untaken.
 * 2. The day's, ten minutes after the teacher's last lesson ends, listing
 *    every lesson still untaken. A teacher's last lesson has no reminder of
 *    its own: it is in the day's, so a one-lesson day gets one message.
 * 3. The evening notice at 20:30 to every teacher with a lesson closing at
 *    21:00, listing what is untaken (or saying all is done). From 20:30 it
 *    stands in for the first two for those lessons, so nobody gets two
 *    messages about the same lesson within minutes.
 *
 * Nothing about a lesson already closed (21:00, or the end of the day for one
 * starting at 21:00 or later), and nothing once the evening window has passed.
 * Several reminders due at once (a server back after a while) are folded: a
 * day's reminder takes the lessons' reminders into it, and the lessons'
 * reminders to one teacher go as one message.
 */
export function dueReminders(lessons: DayLesson[], now: string, done: Set<string>, today: DateOnly): DueReminder[] {
  const out: DueReminder[] = [];
  const byTeacher = new Map<string, DayLesson[]>();
  for (const lesson of lessons) {
    if (!lesson.teacherId || lesson.date !== today) continue;
    byTeacher.set(lesson.teacherId, [...(byTeacher.get(lesson.teacherId) ?? []), lesson]);
  }
  const evening = now >= ATTENDANCE_EVENING_AT && now < ATTENDANCE_CLOSES_AT;

  for (const [teacherId, mine] of byTeacher) {
    mine.sort(byTime);
    const open = (l: DayLesson) => !l.taken && now < attendanceClosesAt(l.startTime);
    // From 20:30 the evening notice speaks for every lesson closing at 21:00.
    const eveningCovers = (l: DayLesson) => now >= ATTENDANCE_EVENING_AT && closesWithDay(l.startTime);

    if (evening && mine.some((l) => closesWithDay(l.startTime)) && !done.has(eveningKey(teacherId, today))) {
      out.push({
        teacherId,
        kind: 'evening',
        keys: [eveningKey(teacherId, today)],
        lessons: mine.filter((l) => closesWithDay(l.startTime) && open(l)),
        closesAt: ATTENDANCE_CLOSES_AT,
      });
    }

    const lastEnd = mine.reduce((max, l) => (l.endTime > max ? l.endTime : max), '00:00');
    const after = (time: string) => now >= addMinutes(time, ATTENDANCE_REMIND_AFTER_MINUTES);
    const pending = mine.filter((l) => open(l) && !eveningCovers(l));

    if (after(lastEnd) && !done.has(dayKey(teacherId, today))) {
      if (pending.length > 0) {
        out.push({
          teacherId,
          kind: 'day',
          keys: [dayKey(teacherId, today), ...pending.map(lessonKey)],
          lessons: pending,
          closesAt: attendanceClosesAt(pending[0].startTime),
        });
      }
      continue;
    }

    const lessonDue = pending.filter((l) => l.endTime < lastEnd && after(l.endTime) && !done.has(lessonKey(l)));
    if (lessonDue.length > 0) {
      out.push({
        teacherId,
        kind: 'lesson',
        keys: lessonDue.map(lessonKey),
        lessons: lessonDue,
        closesAt: attendanceClosesAt(lessonDue[0].startTime),
      });
    }
  }
  return out;
}
