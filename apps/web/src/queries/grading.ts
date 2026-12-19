import { useQuery } from '@tanstack/react-query';
import { gradingApi } from '@/api/grading';
import { qk } from './keys';

/** Read by Settings and by whoever may take attendance; `enabled` is for a window somebody else can open too. */
export const useGradingCategories = (enabled = true) =>
  useQuery({ queryKey: qk.gradingCategories, queryFn: gradingApi.categories, enabled });
