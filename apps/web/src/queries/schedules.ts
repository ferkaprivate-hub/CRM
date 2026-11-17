import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { schedulesApi } from '@/api/schedules';
import { qk } from './keys';

/**
 * A group's schedules and lessons. All of it sits inside the `courses` family,
 * so a write refreshing `SCHEDULE_KEYS` reaches every panel already open.
 */

export const useCalendar = (courseId: string | null, month?: string | null) =>
  useQuery({
    queryKey: qk.courses.calendar(courseId ?? '', { month: month ?? null }),
    queryFn: () => schedulesApi.calendar(courseId!, month),
    enabled: Boolean(courseId),
    // Stepping through a group's months does not flash empty. Another group's
    // month is not a placeholder for this one.
    placeholderData: (previous, query) => (query?.queryKey[2] === courseId ? previous : undefined),
  });

export const useSchedules = (courseId: string | null, enabled = true) =>
  useQuery({
    queryKey: qk.courses.schedules(courseId ?? ''),
    queryFn: () => schedulesApi.list(courseId!),
    enabled: enabled && Boolean(courseId),
  });

export const useLessonDetail = (courseId: string, sessionId: string, date: string) =>
  useQuery({
    queryKey: qk.courses.lesson(courseId, sessionId, date),
    queryFn: () => schedulesApi.lesson(courseId, sessionId, date),
  });

export const useMyLessons = () => useQuery({ queryKey: qk.courses.mine, queryFn: schedulesApi.myLessons });

/** A value that settles a moment after it stops changing, for checks asked while typing. */
export function useDebounced<T>(value: T, ms = 350): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/** A course centre student's lessons in a month, for the calendar on their page. */
export const useStudentLessons = (studentId: string, month: string, enabled = true) =>
  useQuery({
    queryKey: qk.students.lessons(studentId, { month }),
    queryFn: () => schedulesApi.studentLessons(studentId, month),
    enabled,
    placeholderData: (previous, query) => (query?.queryKey[2] === studentId ? previous : undefined),
  });
