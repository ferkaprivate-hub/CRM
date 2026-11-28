import type {
  CalendarMonthDto,
  ChangePreviewDto,
  ChangeScheduleDto,
  CreateScheduleDto,
  LessonAttendanceInput,
  LessonChargeInput,
  LessonDetailDto,
  MoveCheckDto,
  MoveLessonInput,
  MyLessonsDto,
  SaveLessonAttendanceResultDto,
  ScheduleDto,
  ScheduleListDto,
  SchedulePreviewDto,
  StudentLessonsDto,
} from '@edu/contracts';
import { announce, http, qs } from './http';

const lesson = (courseId: string, sessionId: string, date: string) =>
  `/courses/${courseId}/lessons/${sessionId}/${date}`;

/** A group's schedules and lessons. A lesson is addressed by its slot and planned date. */
export const schedulesApi = {
  calendar: (courseId: string, month?: string | null) =>
    http.get<CalendarMonthDto>(`/courses/${courseId}/calendar${qs({ month })}`),
  list: (courseId: string) => http.get<ScheduleListDto>(`/courses/${courseId}/schedules`),

  preview: (courseId: string, body: CreateScheduleDto, editingId?: string | null) =>
    http.post<SchedulePreviewDto>(
      editingId ? `/courses/${courseId}/schedules/${editingId}/preview` : `/courses/${courseId}/schedules/preview`,
      body,
    ),
  create: announce('added', (courseId: string, body: CreateScheduleDto) => http.post<ScheduleDto>(`/courses/${courseId}/schedules`, body)),
  update: announce('saved', (courseId: string, id: string, body: CreateScheduleDto) =>
    http.patch<ScheduleDto>(`/courses/${courseId}/schedules/${id}`, body)),
  remove: announce('deleted', (courseId: string, id: string) => http.delete<ScheduleDto>(`/courses/${courseId}/schedules/${id}`)),

  previewChange: (courseId: string, id: string, body: ChangeScheduleDto) =>
    http.post<ChangePreviewDto>(`/courses/${courseId}/schedules/${id}/change/preview`, body),
  change: announce('saved', (courseId: string, id: string, body: ChangeScheduleDto) =>
    http.post<ScheduleDto>(`/courses/${courseId}/schedules/${id}/change`, body)),

  lesson: (courseId: string, sessionId: string, date: string) =>
    http.get<LessonDetailDto>(lesson(courseId, sessionId, date)),
  saveAttendance: announce('saved', (courseId: string, sessionId: string, date: string, body: LessonAttendanceInput) =>
    http.put<SaveLessonAttendanceResultDto>(`${lesson(courseId, sessionId, date)}/attendance`, body)),
  /** To'lanadi / to'lanmaydi on one missed lesson in a Kunlik group. */
  setCharge: announce('saved', (courseId: string, sessionId: string, date: string, body: LessonChargeInput) =>
    http.put<{ lesson: LessonDetailDto }>(`${lesson(courseId, sessionId, date)}/charge`, body)),
  checkMove: (courseId: string, sessionId: string, date: string, body: MoveLessonInput) =>
    http.post<MoveCheckDto>(`${lesson(courseId, sessionId, date)}/move/check`, body),
  move: announce('saved', (courseId: string, sessionId: string, date: string, body: MoveLessonInput) =>
    http.post<LessonDetailDto>(`${lesson(courseId, sessionId, date)}/move`, body)),

  myLessons: () => http.get<MyLessonsDto>('/my-lessons'),

  /** A course centre student's lessons in one month, in every group they were in. */
  studentLessons: (studentId: string, month?: string | null) =>
    http.get<StudentLessonsDto>(`/students/${studentId}/lessons${qs({ month })}`),
};
