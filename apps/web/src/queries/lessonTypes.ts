import { useQuery } from '@tanstack/react-query';
import { lessonTypesApi } from '@/api/lessonTypes';
import { qk } from './keys';

/** Read by Settings and by whoever may take attendance; `enabled` is for a window somebody else can open too. */
export const useCentreLessonTypes = (enabled = true) =>
  useQuery({ queryKey: qk.centreLessonTypes, queryFn: lessonTypesApi.list, enabled });
