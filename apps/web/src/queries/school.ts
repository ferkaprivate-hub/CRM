import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { AcademicYearDto, LessonJournalQuery } from '@edu/contracts';
import { schoolApi } from '@/api/school';
import { qk } from './keys';

/** Private-school queries. Writes refresh them all through `SCHOOL_KEYS`. */

export const useAcademicYears = () => useQuery({ queryKey: qk.school.years, queryFn: schoolApi.years });

/** The year a screen should open on: the active one, else the most recent. */
export function pickDefaultYear(years: AcademicYearDto[] | undefined): AcademicYearDto | null {
  if (!years || years.length === 0) return null;
  return years.find((y) => y.status === 'active') ?? years[0];
}

export const useTimeSlots = () => useQuery({ queryKey: qk.school.slots, queryFn: schoolApi.slots });

export const useSchoolSettings = () => useQuery({ queryKey: qk.school.settings, queryFn: schoolApi.settings });

export const useLessonTypes = (includeArchived = false) =>
  useQuery({
    queryKey: qk.school.lessonTypes({ includeArchived }),
    queryFn: () => schoolApi.lessonTypes(includeArchived),
  });

export const useSchoolSubjects = (includeArchived = false) =>
  useQuery({
    queryKey: qk.school.subjects({ includeArchived }),
    queryFn: () => schoolApi.subjects(includeArchived),
  });

export const useSchoolClasses = (params: { academicYearId?: string; gradeLevel?: number; search?: string }) =>
  useQuery({
    queryKey: qk.school.classes(params),
    queryFn: () => schoolApi.classes(params),
    enabled: Boolean(params.academicYearId),
    placeholderData: keepPreviousData,
  });

export const useSchoolClass = (id: string | undefined) =>
  useQuery({ queryKey: qk.school.schoolClass(id ?? ''), queryFn: () => schoolApi.schoolClass(id!), enabled: Boolean(id) });

export const useClassMembers = (id: string | undefined) =>
  useQuery({ queryKey: qk.school.members(id ?? ''), queryFn: () => schoolApi.members(id!), enabled: Boolean(id) });

export const useClassSubjects = (id: string | undefined) =>
  useQuery({
    queryKey: qk.school.classSubjects(id ?? ''),
    queryFn: () => schoolApi.classSubjects(id!),
    enabled: Boolean(id),
  });

export const useCurriculum = (params: { academicYearId?: string; gradeLevel?: number }) =>
  useQuery({
    queryKey: qk.school.curriculum(params),
    queryFn: () => schoolApi.curriculum({ academicYearId: params.academicYearId!, gradeLevel: params.gradeLevel }),
    enabled: Boolean(params.academicYearId),
    placeholderData: keepPreviousData,
  });

export const useLessons = (params: { classId?: string; teacherId?: string; academicYearId?: string }, enabled = true) =>
  useQuery({
    queryKey: qk.school.lessons(params),
    queryFn: () => schoolApi.lessons(params),
    enabled: enabled && Boolean(params.classId || params.teacherId || params.academicYearId),
  });

export const useTeacherHome = (enabled = true) =>
  useQuery({ queryKey: qk.school.home, queryFn: schoolApi.home, enabled });

export const useJournal = (params: { classId?: string; subjectId?: string; gradingPeriodId?: string }) =>
  useQuery({
    queryKey: qk.school.journal(params),
    queryFn: () =>
      schoolApi.journal({ classId: params.classId!, subjectId: params.subjectId!, gradingPeriodId: params.gradingPeriodId! }),
    enabled: Boolean(params.classId && params.subjectId && params.gradingPeriodId),
  });

export const useYearJournal = (params: { classId?: string; subjectId?: string }, enabled = true) =>
  useQuery({
    queryKey: qk.school.yearJournal(params),
    queryFn: () => schoolApi.yearJournal({ classId: params.classId!, subjectId: params.subjectId! }),
    enabled: enabled && Boolean(params.classId && params.subjectId),
  });

export const useStudentAcademic = (studentId: string | undefined, enabled = true) =>
  useQuery({
    queryKey: qk.school.academic(studentId ?? ''),
    queryFn: () => schoolApi.academic(studentId!),
    enabled: enabled && Boolean(studentId),
  });

/**
 * What a group's classes are doing now. The server owns the clock, so the page
 * asks again every minute rather than counting down on the viewer's laptop.
 */
export const useGroupNow = (courseId: string, enabled = true) =>
  useQuery({
    queryKey: qk.school.groupNow(courseId),
    queryFn: () => schoolApi.groupNow(courseId),
    refetchInterval: 60_000,
    enabled,
  });

/** Stepping through the weeks keeps the last one on screen until the next arrives. */
export const useGroupWeek = (courseId: string, params: { date: string | null; classId: string | null }) =>
  useQuery({
    queryKey: qk.school.groupWeek(courseId, params),
    queryFn: () => schoolApi.groupWeek(courseId, { date: params.date ?? undefined, classId: params.classId ?? undefined }),
    placeholderData: keepPreviousData,
  });

export const useStudentWeek = (studentId: string, params: { date: string | null }) =>
  useQuery({
    queryKey: qk.school.studentWeek(studentId, params),
    queryFn: () => schoolApi.studentWeek(studentId, { date: params.date ?? undefined }),
    placeholderData: keepPreviousData,
  });

export const useTranscripts = (studentId: string | undefined, enabled = true) =>
  useQuery({
    queryKey: qk.school.transcripts(studentId ?? ''),
    queryFn: () => schoolApi.transcripts(studentId!),
    enabled: enabled && Boolean(studentId),
  });

export const useTranscript = (id: string | undefined) =>
  useQuery({ queryKey: qk.school.transcript(id ?? ''), queryFn: () => schoolApi.transcript(id!), enabled: Boolean(id) });

// ── Lessons as they happen ─────────────────────────────────────────────

export const useLessonJournal = (params: LessonJournalQuery, enabled = true) =>
  useQuery({
    queryKey: qk.school.sessions({ ...params }),
    queryFn: () => schoolApi.sessions(params),
    enabled,
    placeholderData: keepPreviousData,
  });

export const useLessonSession = (id: string | undefined) =>
  useQuery({
    queryKey: qk.school.session(id ?? ''),
    queryFn: () => schoolApi.session(id!),
    enabled: Boolean(id),
  });

export const useSchoolMonitoring = (date: string, enabled = true) =>
  useQuery({
    queryKey: qk.school.monitoring(date),
    queryFn: () => schoolApi.monitoring(date),
    enabled,
    placeholderData: keepPreviousData,
  });

export const useAttendanceReport = (params: { classId?: string; from: string; to: string }) =>
  useQuery({
    queryKey: qk.school.attendanceReport(params),
    queryFn: () => schoolApi.attendanceReport({ classId: params.classId!, from: params.from, to: params.to }),
    enabled: Boolean(params.classId),
    placeholderData: keepPreviousData,
  });

export const useGradeReport = (params: { classId?: string; gradingPeriodId?: string }) =>
  useQuery({
    queryKey: qk.school.gradeReport(params),
    queryFn: () =>
      schoolApi.gradeReport({ classId: params.classId!, gradingPeriodId: params.gradingPeriodId! }),
    enabled: Boolean(params.classId && params.gradingPeriodId),
    placeholderData: keepPreviousData,
  });

export const useStudentAttendance = (
  studentId: string | undefined,
  params: { from: string; to: string },
  enabled = true,
) =>
  useQuery({
    queryKey: qk.school.studentAttendance(studentId ?? '', params),
    queryFn: () => schoolApi.studentAttendance(studentId!, params),
    enabled: enabled && Boolean(studentId),
  });
