import type { CreateGradingCategoryInput, GradingCategoryDto, UpdateGradingCategoryInput } from '@edu/contracts';
import { announce, http } from './http';

/**
 * A course centre's grading categories. The grades themselves travel with the
 * lesson's attendance: see `schedulesApi.saveAttendance`.
 */
export const gradingApi = {
  categories: () => http.get<GradingCategoryDto[]>('/grading-categories'),
  create: announce('added', (body: CreateGradingCategoryInput) => http.post<GradingCategoryDto>('/grading-categories', body)),
  update: announce('saved', (id: string, body: UpdateGradingCategoryInput) =>
    http.patch<GradingCategoryDto>(`/grading-categories/${id}`, body)),
  remove: announce('deleted', (id: string) => http.delete<GradingCategoryDto>(`/grading-categories/${id}`)),
};
