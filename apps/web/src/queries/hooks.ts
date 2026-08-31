import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import {
  activityApi,
  adminApi,
  coursesApi,
  discountsApi,
  enrollmentsApi,
  expensesApi,
  financeApi,
  notificationsApi,
  officesApi,
  paymentsApi,
  searchApi,
  settingsApi,
  staffApi,
  studentDiscountsApi,
  studentsApi,
  teachersApi,
  type ListParams,
} from '@/api/resources';
import { FINANCE_KEYS, qk } from './keys';

/**
 * Debounce a value before it reaches a query key.
 *
 * The pre-rewrite pages debounced their fetch calls by hand with 250 ms and
 * 300 ms timers. Debouncing the *key* instead means React Query dedupes and
 * caches per settled term, and `keepPreviousData` holds the old rows on screen
 * while the new ones load.
 */
export function useDebouncedValue<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

const listOptions = {
  placeholderData: keepPreviousData,
} as const;

// ── Lists ───────────────────────────────────────────────────────────────────

export const useStudents = (params: ListParams = {}) =>
  useQuery({ queryKey: qk.students.list(params), queryFn: () => studentsApi.list(params), ...listOptions });

export const useStudent = (id: string | null) =>
  useQuery({ queryKey: qk.students.detail(id ?? ''), queryFn: () => studentsApi.get(id!), enabled: Boolean(id) });

export const useTeachers = (params: ListParams = {}) =>
  useQuery({ queryKey: qk.teachers.list(params), queryFn: () => teachersApi.list(params), ...listOptions });

export const useCourses = (params: ListParams = {}) =>
  useQuery({ queryKey: qk.courses.list(params), queryFn: () => coursesApi.list(params), ...listOptions });

export const useCourse = (id: string | null) =>
  useQuery({ queryKey: qk.courses.detail(id ?? ''), queryFn: () => coursesApi.get(id!), enabled: Boolean(id) });

export const useOffices = (params: ListParams = {}) =>
  useQuery({ queryKey: qk.offices.list(params), queryFn: () => officesApi.list(params), ...listOptions });

export const useStaff = (params: ListParams = {}) =>
  useQuery({ queryKey: qk.staff.list(params), queryFn: () => staffApi.list(params), ...listOptions });

export const useExpenses = (params: ListParams = {}) =>
  useQuery({ queryKey: qk.expenses.list(params), queryFn: () => expensesApi.list(params), ...listOptions });

export const useEnrollments = (params: ListParams = {}) =>
  useQuery({ queryKey: qk.enrollments.list(params), queryFn: () => enrollmentsApi.list(params), ...listOptions });

export const usePayments = (params: ListParams = {}) =>
  useQuery({ queryKey: qk.payments.list(params), queryFn: () => paymentsApi.list(params), ...listOptions });

export const useDiscounts = (params: ListParams = {}) =>
  useQuery({ queryKey: qk.discounts.list(params), queryFn: () => discountsApi.list(params), ...listOptions });

export const useStudentDiscounts = (params: ListParams = {}) =>
  useQuery({
    queryKey: qk.studentDiscounts.list(params),
    queryFn: () => studentDiscountsApi.list(params),
    ...listOptions,
  });

export const useActivity = (params: { entityType?: string; entityId?: string } = {}) =>
  useQuery({
    queryKey: qk.activity.list(params),
    queryFn: () => activityApi.list({ ...params, pageSize: 30 }),
    enabled: Boolean(params.entityId),
  });

export const useSettings = () =>
  useQuery({ queryKey: qk.settings, queryFn: settingsApi.get });

// ── Finance ─────────────────────────────────────────────────────────────────

export const useDebtors = (params: Parameters<typeof financeApi.debtors>[0] = {}) =>
  useQuery({ queryKey: qk.debtors.list(params), queryFn: () => financeApi.debtors(params), ...listOptions });

export const useDashboard = (officeId?: string) =>
  useQuery({
    queryKey: [...qk.dashboard.summary, officeId ?? 'all'],
    queryFn: () => financeApi.dashboard(officeId),
  });

export const useRevenueTrend = (months = 6) =>
  useQuery({ queryKey: qk.dashboard.revenue(months), queryFn: () => financeApi.revenueTrend(months) });

export const useTimeline = (params: { studentId?: string; courseId?: string }) =>
  useQuery({
    queryKey: qk.payments.timeline(params),
    queryFn: () => financeApi.timeline(params),
    enabled: Boolean(params.studentId || params.courseId),
  });

export const useSearch = (term: string) => {
  const debounced = useDebouncedValue(term, 250);
  return useQuery({
    queryKey: qk.search(debounced),
    queryFn: () => searchApi.query(debounced),
    // The server ignores anything shorter anyway; this avoids the round-trip.
    enabled: debounced.trim().length >= 2,
  });
};

// ── Notifications ───────────────────────────────────────────────────────────

export const useNotifications = (params: ListParams = {}) =>
  useQuery({ queryKey: qk.notifications.list(params), queryFn: () => notificationsApi.list(params) });

// ── Admin ───────────────────────────────────────────────────────────────────

export const useAdminStats = () => useQuery({ queryKey: qk.admin.stats, queryFn: adminApi.stats });

export const useAdminVisits = (days = 7) =>
  useQuery({ queryKey: qk.admin.visits(days), queryFn: () => adminApi.visits(days) });

export const useRegistrations = (params: ListParams = {}) =>
  useQuery({ queryKey: qk.admin.registrations(params), queryFn: () => adminApi.registrations(params), ...listOptions });

export const useAdminOrganizations = (params: ListParams = {}) =>
  useQuery({ queryKey: qk.admin.organizations(params), queryFn: () => adminApi.organizations(params), ...listOptions });

export const useTelegramSettings = () =>
  useQuery({ queryKey: qk.admin.telegram, queryFn: adminApi.telegram });

// ── Mutations ───────────────────────────────────────────────────────────────

/**
 * A mutation that invalidates the keys it affects.
 *
 * Passing the affected keys explicitly, rather than invalidating everything,
 * keeps a payment from refetching the admin dashboard — but financial writes
 * genuinely do touch several screens, hence FINANCE_KEYS.
 */
export function useInvalidatingMutation<TArgs, TResult>(
  fn: (args: TArgs) => Promise<TResult>,
  keys: readonly QueryKey[],
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      for (const key of keys) void client.invalidateQueries({ queryKey: key });
    },
  });
}

export const useRecordPayment = () =>
  useInvalidatingMutation(financeApi.record, FINANCE_KEYS);

export const useMarkPaid = () =>
  useInvalidatingMutation(
    ({ id, paymentMethod }: { id: string; paymentMethod?: string }) =>
      financeApi.markPaid(id, paymentMethod),
    FINANCE_KEYS,
  );
