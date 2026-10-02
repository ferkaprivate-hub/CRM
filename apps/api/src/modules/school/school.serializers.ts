import type {
  AcademicYearDto,
  ClassHistoryDto,
  FinalGradeDto,
  GradeDto,
  GradingPeriodDto,
  LessonDto,
  LessonTypeDto,
  LessonTypeRef,
  StudentExitDto,
  SubjectDto,
  TimeSlotDto,
  TranscriptDto,
  Weekday,
} from '@edu/contracts';
import type {
  AcademicYear,
  FinalGrade,
  Grade,
  GradingPeriod,
  Lesson,
  LessonType,
  SchoolClass,
  StudentClassHistory,
  StudentExit,
  Subject,
  Teacher,
  TimeSlot,
  Transcript,
} from '../../database/entities';

const iso = (d: Date | string | null | undefined): string =>
  d instanceof Date ? d.toISOString() : String(d ?? '');

export const className = (c: Pick<SchoolClass, 'gradeLevel' | 'section'>): string =>
  `${c.gradeLevel}-${c.section}`;

export const teacherName = (t: Pick<Teacher, 'firstName' | 'lastName'> | null | undefined): string | null =>
  t ? `${t.firstName} ${t.lastName}`.trim() : null;

/** Postgres `time` comes back as `HH:MM:SS`; the wire format is `HH:MM`. */
export const hhmm = (t: string): string => t.slice(0, 5);

export function toPeriodDto(p: GradingPeriod): GradingPeriodDto {
  return {
    id: p.id,
    academicYearId: p.academicYearId,
    name: p.name,
    sequence: p.sequence,
    startDate: p.startDate,
    endDate: p.endDate,
    locked: p.locked,
    lockedAt: p.lockedAt ? iso(p.lockedAt) : null,
  };
}

export function toAcademicYearDto(y: AcademicYear): AcademicYearDto {
  return {
    id: y.id,
    name: y.name,
    startDate: y.startDate,
    endDate: y.endDate,
    periodType: y.periodType,
    status: y.status,
    periods: [...(y.periods ?? [])].sort((a, b) => a.sequence - b.sequence).map(toPeriodDto),
    createdAt: iso(y.createdAt),
  };
}

export function toTimeSlotDto(s: TimeSlot): TimeSlotDto {
  return { id: s.id, lessonNumber: s.lessonNumber, startTime: hhmm(s.startTime), endTime: hhmm(s.endTime) };
}

export function toSubjectDto(s: Subject): SubjectDto {
  return { id: s.id, name: s.name, archived: s.archived };
}

export function toLessonTypeDto(t: LessonType): LessonTypeDto {
  return { id: t.id, code: t.code, name: t.name, sequence: t.sequence, archived: t.archived };
}

/**
 * The three fields every row carrying a lesson type repeats. The name travels
 * with the id so a list never needs a second lookup, and the code travels with
 * both so the browser can translate the six built-in types.
 */
export const lessonTypeRef = (
  id: string | null,
  type: Pick<LessonType, 'code' | 'name'> | null | undefined,
): LessonTypeRef => ({
  lessonTypeId: id,
  lessonTypeCode: type?.code ?? null,
  lessonTypeName: type?.name ?? null,
});

export function toHistoryDto(h: StudentClassHistory, yearName: string): ClassHistoryDto {
  return {
    id: h.id,
    studentId: h.studentId,
    classId: h.classId,
    className: h.schoolClass ? className(h.schoolClass) : '',
    academicYearId: h.academicYearId,
    academicYearName: yearName,
    gradeLevel: h.schoolClass?.gradeLevel ?? 0,
    startDate: h.startDate,
    endDate: h.endDate,
    endReason: h.endReason,
  };
}

export function toExitDto(e: StudentExit): StudentExitDto {
  return {
    id: e.id,
    studentId: e.studentId,
    exitDate: e.exitDate,
    reason: e.reason,
    destinationSchool: e.destinationSchool,
    createdAt: iso(e.createdAt),
  };
}

export function toLessonDto(l: Lesson): LessonDto {
  return {
    id: l.id,
    academicYearId: l.academicYearId,
    classId: l.classId,
    className: l.schoolClass ? className(l.schoolClass) : '',
    subjectId: l.subjectId,
    subjectName: l.subject?.name ?? '',
    teacherId: l.teacherId,
    teacherName: teacherName(l.teacher),
    timeSlotId: l.timeSlotId,
    dayOfWeek: l.dayOfWeek as Weekday,
    room: l.room,
    ...lessonTypeRef(l.lessonTypeId, l.lessonType),
  };
}

export function toGradeDto(g: Grade, enteredByName: string | null = null): GradeDto {
  return {
    id: g.id,
    studentId: g.studentId,
    subjectId: g.subjectId,
    classId: g.classId,
    gradingPeriodId: g.gradingPeriodId,
    lessonSessionId: g.lessonSessionId,
    value: g.value,
    ...lessonTypeRef(g.lessonTypeId, g.lessonType),
    gradeDate: g.gradeDate,
    comment: g.comment,
    teacherId: g.teacherId,
    enteredByName,
    createdAt: iso(g.createdAt),
  };
}

export function toFinalGradeDto(f: FinalGrade): FinalGradeDto {
  return {
    id: f.id,
    studentId: f.studentId,
    subjectId: f.subjectId,
    academicYearId: f.academicYearId,
    gradingPeriodId: f.gradingPeriodId,
    value: f.value,
    confirmedAt: iso(f.updatedAt ?? f.createdAt),
  };
}

export function toTranscriptDto(t: Transcript, generatedByName: string | null = null): TranscriptDto {
  return {
    id: t.id,
    studentId: t.studentId,
    academicYearId: t.academicYearId,
    gradingPeriodId: t.gradingPeriodId,
    documentNumber: t.documentNumber,
    snapshot: t.snapshot,
    generatedByName,
    createdAt: iso(t.createdAt),
  };
}
