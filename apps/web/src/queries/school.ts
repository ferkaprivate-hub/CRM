import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { AcademicYearDto } from '@edu/contracts';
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

export const useTranscripts = (studentId: string | undefined, enabled = true) =>
  useQuery({
    queryKey: qk.school.transcripts(studentId ?? ''),
    queryFn: () => schoolApi.transcripts(studentId!),
    enabled: enabled && Boolean(studentId),
  });

export const useTranscript = (id: string | undefined) =>
  useQuery({ queryKey: qk.school.transcript(id ?? ''), queryFn: () => schoolApi.transcript(id!), enabled: Boolean(id) });
