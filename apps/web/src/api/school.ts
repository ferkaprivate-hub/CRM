import type {
  GroupNowDto,
  GroupWeekDto,
  StudentWeekDto,
  AcademicYearDto,
  AddClassStudentsDto,
  AttendanceReportDto,
  ClassMemberDto,
  ClassSubjectDto,
  CopyCurriculumDto,
  CopyCurriculumResultDto,
  CreateAcademicYearDto,
  CreateCurriculumDto,
  CreateGradeDto,
  CreateLessonDto,
  CreateLessonTypeDto,
  CreateSchoolClassDto,
  CreateTimeSlotDto,
  CreateTranscriptDto,
  CurriculumItemDto,
  FinalGradeDto,
  GradeDto,
  GradeReportDto,
  GradingPeriodDto,
  JournalDto,
  LessonDto,
  LessonJournalQuery,
  LessonSessionDetailDto,
  LessonSessionDto,
  LessonTypeDto,
  OpenLessonSessionDto,
  RemoveFromSchoolDto,
  RoomConflictDto,
  SaveAttendanceDto,
  SaveAttendanceResultDto,
  SaveGradesResultDto,
  SaveSessionGradesDto,
  SchoolClassDto,
  SchoolMonitoringDto,
  SchoolSettingsDto,
  SetFinalGradeDto,
  StudentAcademicDto,
  StudentAttendanceDto,
  SubjectDto,
  TeacherAccountResultDto,
  TeacherHomeDto,
  TimeSlotDto,
  TranscriptDto,
  TransferStudentDto,
  UpdateAcademicYearDto,
  UpdateCurriculumDto,
  UpdateGradeDto,
  UpdateGradingPeriodDto,
  UpdateLessonDto,
  UpdateLessonSessionDto,
  UpdateLessonTypeDto,
  UpdateSchoolClassDto,
  UpdateTimeSlotDto,
  UserStatus,
  YearJournalDto,
} from '@edu/contracts';
import { announce, http, qs } from './http';

/** Private-school endpoints. The server refuses all of them for course centers. */
export const schoolApi = {
  years: () => http.get<AcademicYearDto[]>('/school/academic-years'),
  createYear: announce('added', (body: CreateAcademicYearDto) => http.post<AcademicYearDto>('/school/academic-years', body)),
  updateYear: announce('saved', (id: string, body: UpdateAcademicYearDto) =>
    http.patch<AcademicYearDto>(`/school/academic-years/${id}`, body)),
  removeYear: announce('deleted', (id: string) => http.delete<AcademicYearDto>(`/school/academic-years/${id}`)),
  updatePeriod: announce('saved', (id: string, body: UpdateGradingPeriodDto) =>
    http.patch<GradingPeriodDto>(`/school/grading-periods/${id}`, body)),

  slots: () => http.get<TimeSlotDto[]>('/school/time-slots'),
  createSlot: announce('added', (body: CreateTimeSlotDto) => http.post<TimeSlotDto>('/school/time-slots', body)),
  updateSlot: announce('saved', (id: string, body: UpdateTimeSlotDto) => http.patch<TimeSlotDto>(`/school/time-slots/${id}`, body)),
  removeSlot: announce('deleted', (id: string) => http.delete<TimeSlotDto>(`/school/time-slots/${id}`)),
  settings: () => http.get<SchoolSettingsDto>('/school/settings'),
  updateSettings: announce('saved', (body: SchoolSettingsDto) => http.patch<SchoolSettingsDto>('/school/settings', body)),
  subjects: (includeArchived = false) =>
    http.get<SubjectDto[]>(`/school/subjects${qs({ includeArchived: includeArchived ? 'true' : undefined })}`),
  updateSubject: announce('saved', (id: string, body: { name?: string; archived?: boolean }) =>
    http.patch<SubjectDto>(`/school/subjects/${id}`, body)),

  lessonTypes: (includeArchived = false) =>
    http.get<LessonTypeDto[]>(`/school/lesson-types${qs({ includeArchived: includeArchived ? 'true' : undefined })}`),
  createLessonType: announce('added', (body: CreateLessonTypeDto) => http.post<LessonTypeDto>('/school/lesson-types', body)),
  updateLessonType: announce('saved', (id: string, body: UpdateLessonTypeDto) =>
    http.patch<LessonTypeDto>(`/school/lesson-types/${id}`, body)),
  removeLessonType: announce('deleted', (id: string) => http.delete<LessonTypeDto>(`/school/lesson-types/${id}`)),

  classes: (params: { academicYearId?: string; gradeLevel?: number; search?: string }) =>
    http.get<SchoolClassDto[]>(`/school/classes${qs(params)}`),
  schoolClass: (id: string) => http.get<SchoolClassDto>(`/school/classes/${id}`),
  createClass: announce('added', (body: CreateSchoolClassDto) => http.post<SchoolClassDto>('/school/classes', body)),
  updateClass: announce('saved', (id: string, body: UpdateSchoolClassDto) => http.patch<SchoolClassDto>(`/school/classes/${id}`, body)),
  removeClass: announce('deleted', (id: string) => http.delete<SchoolClassDto>(`/school/classes/${id}`)),
  setClassGroup: announce('saved', (id: string, courseId: string | null) =>
    http.put<SchoolClassDto>(`/school/classes/${id}/group`, { courseId })),
  groupNow: (courseId: string) => http.get<GroupNowDto>(`/school/groups/${courseId}/now`),
  groupWeek: (courseId: string, params: { date?: string; classId?: string }) =>
    http.get<GroupWeekDto>(`/school/groups/${courseId}/week${qs(params)}`),
  studentWeek: (studentId: string, params: { date?: string }) =>
    http.get<StudentWeekDto>(`/school/students/${studentId}/week${qs(params)}`),
  members: (classId: string) => http.get<ClassMemberDto[]>(`/school/classes/${classId}/students`),
  addStudents: announce('added', (classId: string, body: AddClassStudentsDto) =>
    http.post<ClassMemberDto[]>(`/school/classes/${classId}/students`, body)),
  classSubjects: (classId: string) => http.get<ClassSubjectDto[]>(`/school/classes/${classId}/subjects`),
  updateAssignment: announce('saved', (id: string, teacherId: string | null) =>
    http.patch<ClassSubjectDto[]>(`/school/assignments/${id}`, { teacherId })),
  transfer: announce('saved', (studentId: string, body: TransferStudentDto) =>
    http.post<unknown>(`/school/students/${studentId}/transfer`, body)),
  removeFromSchool: announce('saved', (studentId: string, body: RemoveFromSchoolDto) =>
    http.post<unknown>(`/school/students/${studentId}/remove`, body)),
  academic: (studentId: string) => http.get<StudentAcademicDto>(`/school/students/${studentId}/academic`),

  curriculum: (params: { academicYearId: string; gradeLevel?: number; includeArchived?: 'true' }) =>
    http.get<CurriculumItemDto[]>(`/school/curriculum${qs(params)}`),
  createCurriculum: announce('added', (body: CreateCurriculumDto) => http.post<CurriculumItemDto>('/school/curriculum', body)),
  updateCurriculum: announce('saved', (id: string, body: UpdateCurriculumDto) =>
    http.patch<CurriculumItemDto>(`/school/curriculum/${id}`, body)),
  copyCurriculum: (body: CopyCurriculumDto) => http.post<CopyCurriculumResultDto>('/school/curriculum/copy', body),

  lessons: (params: { classId?: string; teacherId?: string; academicYearId?: string }) =>
    http.get<LessonDto[]>(`/school/lessons${qs(params)}`),
  createLesson: announce('added', (body: CreateLessonDto) => http.post<LessonDto>('/school/lessons', body)),
  updateLesson: announce('saved', (id: string, body: UpdateLessonDto) => http.patch<LessonDto>(`/school/lessons/${id}`, body)),
  removeLesson: announce('deleted', (id: string) => http.delete<LessonDto>(`/school/lessons/${id}`)),
  roomConflicts: (params: {
    academicYearId: string;
    timeSlotId: string;
    dayOfWeek: number;
    room: string;
    exceptId?: string;
  }) => http.get<RoomConflictDto[]>(`/school/lessons/room-conflicts${qs(params)}`),

  // Lessons as they happen: the journal, one open lesson, and its two sheets.
  sessions: (params: LessonJournalQuery) => http.get<LessonSessionDto[]>(`/school/sessions${qs({ ...params })}`),
  sessionDay: (params: { date: string; classId?: string; teacherId?: string }) =>
    http.get<LessonSessionDto[]>(`/school/sessions/day${qs(params)}`),
  session: (id: string) => http.get<LessonSessionDetailDto>(`/school/sessions/${id}`),
  openSession: (body: OpenLessonSessionDto) =>
    http.post<LessonSessionDetailDto>('/school/sessions/open', body),
  updateSession: announce('saved', (id: string, body: UpdateLessonSessionDto) =>
    http.patch<LessonSessionDetailDto>(`/school/sessions/${id}`, body)),
  saveAttendance: announce('saved', (id: string, body: SaveAttendanceDto) =>
    http.put<SaveAttendanceResultDto>(`/school/sessions/${id}/attendance`, body)),
  markAllPresent: announce('saved', (id: string) =>
    http.post<SaveAttendanceResultDto>(`/school/sessions/${id}/attendance/all-present`, {})),
  saveSessionGrades: announce('saved', (id: string, body: SaveSessionGradesDto) =>
    http.put<SaveGradesResultDto>(`/school/sessions/${id}/grades`, body)),

  monitoring: (date: string) => http.get<SchoolMonitoringDto>(`/school/monitoring${qs({ date })}`),
  attendanceReport: (params: { classId: string; from: string; to: string }) =>
    http.get<AttendanceReportDto>(`/school/reports/attendance${qs(params)}`),
  gradeReport: (params: { classId: string; gradingPeriodId: string }) =>
    http.get<GradeReportDto>(`/school/reports/grades${qs(params)}`),
  studentAttendance: (studentId: string, params: { from: string; to: string }) =>
    http.get<StudentAttendanceDto>(`/school/students/${studentId}/attendance${qs(params)}`),

  home: () => http.get<TeacherHomeDto>('/school/me'),
  journal: (params: { classId: string; subjectId: string; gradingPeriodId: string }) =>
    http.get<JournalDto>(`/school/journal${qs(params)}`),
  yearJournal: (params: { classId: string; subjectId: string }) =>
    http.get<YearJournalDto>(`/school/journal/year${qs(params)}`),
  createGrade: announce('added', (body: CreateGradeDto) => http.post<GradeDto>('/school/grades', body)),
  updateGrade: announce('saved', (id: string, body: UpdateGradeDto) => http.patch<GradeDto>(`/school/grades/${id}`, body)),
  voidGrade: announce('deleted', (id: string) => http.delete<GradeDto>(`/school/grades/${id}`)),
  setFinal: announce('saved', (body: SetFinalGradeDto) => http.put<FinalGradeDto>('/school/final-grades', body)),

  createTranscript: announce('added', (body: CreateTranscriptDto) => http.post<TranscriptDto>('/school/transcripts', body)),
  transcript: (id: string) => http.get<TranscriptDto>(`/school/transcripts/${id}`),
  transcripts: (studentId: string) => http.get<TranscriptDto[]>(`/school/transcripts${qs({ studentId })}`),

  createTeacherLogin: announce('added', (teacherId: string) =>
    http.post<TeacherAccountResultDto>(`/teachers/${teacherId}/account`, {})),
  resetTeacherPassword: announce('passwordReset', (teacherId: string) =>
    http.post<TeacherAccountResultDto>(`/teachers/${teacherId}/account/reset-password`, {})),
  setTeacherLoginStatus: announce('saved', (teacherId: string, status: UserStatus) =>
    http.patch<unknown>(`/teachers/${teacherId}/account`, { status })),
};
