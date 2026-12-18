import type { CentreLessonTypeDto, CentreLessonTypeInput } from '@edu/contracts';
import { announce, http } from './http';

/**
 * A course centre's types of lesson. Which one a lesson has travels with its
 * attendance: see `schedulesApi.saveAttendance`. A school's are in `schoolApi`.
 */
export const lessonTypesApi = {
  list: () => http.get<CentreLessonTypeDto[]>('/lesson-types'),
  create: announce('added', (body: CentreLessonTypeInput) => http.post<CentreLessonTypeDto>('/lesson-types', body)),
  rename: announce('saved', (id: string, body: CentreLessonTypeInput) => http.patch<CentreLessonTypeDto>(`/lesson-types/${id}`, body)),
  remove: announce('deleted', (id: string) => http.delete<CentreLessonTypeDto>(`/lesson-types/${id}`)),
};
