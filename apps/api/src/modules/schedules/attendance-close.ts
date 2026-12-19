import { ATTENDANCE_CLOSES_AT, type DateOnly } from '@edu/contracts';

/**
 * When a course centre lesson's register closes for teacher accounts (the
 * owner's decision of 2026-12-12: "at 21:00 attendance closes for teachers").
 * Pure: "now" is passed in, as `today` and `HH:MM`.
 *
 * Every lesson dated a day closes at 21:00 that day, however late it ends: a
 * register is taken at the start of a lesson and is open all day, so a lesson
 * still running at 21:00 is marked before then, and the 20:30 notice says so.
 * A lesson that *starts* at 21:00 or later could not be, so it closes at the
 * end of its day instead (`24:00`) and stays out of that day's 21:00 close:
 * no parents' table waits for it and it is never counted as skipped.
 */
export const END_OF_DAY = '24:00';

/** `HH:MM` on the lesson's own date. */
export function attendanceClosesAt(startTime: string): string {
  return startTime.slice(0, 5) >= ATTENDANCE_CLOSES_AT ? END_OF_DAY : ATTENDANCE_CLOSES_AT;
}

/** Whether the lesson belongs to its day's 21:00 close (reports, skips). */
export function closesWithDay(startTime: string): boolean {
  return attendanceClosesAt(startTime) === ATTENDANCE_CLOSES_AT;
}

/** Closed for a teacher account: an earlier day's lesson always, today's once its time has come. */
export function attendanceClosed(lesson: { date: DateOnly; startTime: string }, today: DateOnly, now: string): boolean {
  if (lesson.date < today) return true;
  if (lesson.date > today) return false;
  return now >= attendanceClosesAt(lesson.startTime);
}

/** `HH:MM` plus minutes, without wrapping: `23:55` + 10 is `24:05`, which no clock reading reaches. */
export function addMinutes(time: string, minutes: number): string {
  const [h, m] = time.slice(0, 5).split(':').map(Number);
  const total = h * 60 + m + minutes;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}
