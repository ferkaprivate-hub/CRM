import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import {
  activityApi,
  adminApi,
  camerasApi,
  contractsApi,
  coursesApi,
  crmApi,
  platformRolesApi,
  rolesApi,
  discountsApi,
  enrollmentsApi,
  expensesApi,
  financeApi,
  notificationsApi,
  officesApi,
  paymentsApi,
  roomsApi,
  searchApi,
  settingsApi,
  staffApi,
  studentDiscountsApi,
  studentsApi,
  tasksApi,
  teachersApi,
  telegramApi,
  directorBotApi,
  teacherBotApi,
  type ListParams,
} from '@/api/resources';
import { FINANCE_KEYS, qk } from './keys';
import { MAX_PAGE_SIZE, type Paginated } from '@edu/contracts';
import { ApiError } from '@/api/http';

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

/**
 * Everything the student detail panel shows, as ONE cache entry.
 *
 * Keyed under the students family on purpose: `invalidateQueries(['students'])`
 * — which every student write already does — refreshes the open panel too. Held
 * as local `useState` (as this was before), the panel kept showing the values it
 * loaded on mount, so editing a student in the list modal appeared to do nothing
 * until the page was reloaded by hand.
 */
/**
 * A part of a detail panel the caller's role does not open (payments, say)
 * comes back empty instead of failing the whole panel. Only a 403 is
 * forgiven; anything else still fails loudly.
 */
function orEmpty<T>(request: Promise<Paginated<T>>): Promise<Paginated<T>> {
  return request.catch((err: unknown) => {
    if (err instanceof ApiError && err.status === 403) return { items: [] as T[], total: 0, page: 1, pageSize: 0, totalPages: 0 };
    throw err;
  });
}

export const useStudentDetail = (id: string | null) =>
  useQuery({
    queryKey: qk.students.detail(id ?? ''),
    queryFn: async () => {
      const [student, enrollments, payments, logs, studentDiscounts] = await Promise.all([
        studentsApi.get(id!),
        enrollmentsApi.list({ studentId: id!, pageSize: 100 }),
        orEmpty(paymentsApi.list({ studentId: id!, pageSize: 200 })),
        orEmpty(activityApi.list({ entityType: 'student', entityId: id! })),
        orEmpty(studentDiscountsApi.list({ studentId: id!, pageSize: 100 })),
      ]);
      return {
        student,
        enrollments: enrollments.items,
        payments: payments.items,
        logs: logs.items,
        studentDiscounts: studentDiscounts.items,
      };
    },
    enabled: Boolean(id),
  });

export const useTeachers = (params: ListParams = {}) =>
  useQuery({ queryKey: qk.teachers.list(params), queryFn: () => teachersApi.list(params), ...listOptions });

/** One teacher, for their page. Inside the family, so the list's edits refresh it. */
export const useTeacherDetail = (id: string | null) =>
  useQuery({ queryKey: qk.teachers.detail(id ?? ''), queryFn: () => teachersApi.get(id!), enabled: Boolean(id) });

export const useCourses = (params: ListParams = {}) =>
  useQuery({ queryKey: qk.courses.list(params), queryFn: () => coursesApi.list(params), ...listOptions });

/**
 * Every group, page after page (the API gives at most `MAX_PAGE_SIZE` at a
 * time), in the API's order: by name. For the Groups page, which searches and
 * filters by branch in the browser as Students and Teachers do, and used to
 * show only the first 100. A group added between two pages could come twice,
 * so each is kept once.
 */
export const useAllCourses = () =>
  useQuery({
    queryKey: qk.courses.list({ all: true }),
    queryFn: async () => {
      const first = await coursesApi.list({ page: 1, pageSize: MAX_PAGE_SIZE });
      const rest = await Promise.all(
        Array.from({ length: Math.max(0, first.totalPages - 1) }, (_, i) =>
          coursesApi.list({ page: i + 2, pageSize: MAX_PAGE_SIZE }),
        ),
      );
      const byId = new Map<string, (typeof first.items)[number]>();
      for (const page of [first, ...rest]) {
        for (const course of page.items) if (!byId.has(course.id)) byId.set(course.id, course);
      }
      return [...byId.values()];
    },
    ...listOptions,
  });

/** The group detail panel's data, as one cache entry. See `useStudentDetail`. */
export const useCourseDetail = (id: string | null) =>
  useQuery({
    queryKey: qk.courses.detail(id ?? ''),
    queryFn: async () => {
      const [course, enrollments, payments, logs, studentDiscounts] = await Promise.all([
        coursesApi.get(id!),
        enrollmentsApi.list({ courseId: id!, pageSize: 200 }),
        orEmpty(paymentsApi.list({ courseId: id!, pageSize: 200 })),
        orEmpty(activityApi.list({ entityType: 'course', entityId: id! })),
        orEmpty(studentDiscountsApi.list({ courseId: id!, pageSize: 200 })),
      ]);
      return {
        course,
        enrollments: enrollments.items,
        payments: payments.items,
        logs: logs.items,
        studentDiscounts: studentDiscounts.items,
      };
    },
    enabled: Boolean(id),
  });

export const useOffices = (params: ListParams = {}) =>
  useQuery({ queryKey: qk.offices.list(params), queryFn: () => officesApi.list(params), ...listOptions });

export const useRooms = (params: ListParams = {}) =>
  useQuery({ queryKey: qk.rooms.list(params), queryFn: () => roomsApi.list(params), ...listOptions });

/**
 * What is in each room right now.
 *
 * Polled rather than computed in the browser: which lesson is live depends on
 * the organization's clock, and a laptop with the wrong time — or simply left
 * open since yesterday — would put the camera button on the wrong room. Thirty
 * seconds is fine for a schedule measured in forty-five-minute lessons.
 */
export const useCameraLive = (enabled = true) =>
  useQuery({
    queryKey: qk.cameras.live,
    queryFn: () => camerasApi.live(),
    enabled,
    refetchInterval: 30_000,
    staleTime: 15_000,
  });

/**
 * Tasks for a person or a student. Refetched on focus, unlike the rest of the
 * app: a boss assigning work in another tab is exactly the change somebody
 * coming back to this one needs to see.
 */
export const useTasks = (params: ListParams = {}, enabled = true) =>
  useQuery({
    queryKey: qk.tasks.list(params),
    queryFn: () => tasksApi.list(params),
    enabled,
    staleTime: 15_000,
    refetchOnWindowFocus: true,
  });

/**
 * The CRM polls, because a new lead arrives from outside this browser: the
 * advert form is somebody else's session. The bell is pushed over the socket,
 * but the list itself would otherwise sit unchanged until a manual reload.
 */
export const useLeadStatuses = () =>
  useQuery({ queryKey: qk.crm.statuses, queryFn: () => crmApi.statuses(), staleTime: 30_000 });

export const useLeadCampaigns = (enabled = true) =>
  useQuery({ queryKey: qk.crm.campaigns, queryFn: () => crmApi.campaigns(), enabled, staleTime: 30_000 });

export const useLeads = (params: ListParams = {}) =>
  useQuery({
    queryKey: qk.crm.leads(params),
    queryFn: () => crmApi.leads(params),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });

export const useLead = (id: string | null) =>
  useQuery({
    queryKey: qk.crm.lead(id ?? ''),
    queryFn: () => crmApi.lead(id!),
    enabled: Boolean(id),
    refetchInterval: 20_000,
  });

/** The owner's Telegram bots and what each is for. */
export const useTelegramBots = () => useQuery({ queryKey: qk.admin.telegram, queryFn: adminApi.telegramBots });

/** The centres' bots' @names for a group form's links; they change only when the owner switches a bot. */
export const useDebtorsBot = (enabled = true) =>
  useQuery({ queryKey: qk.telegram.debtorsBot, queryFn: telegramApi.debtorsBot, enabled, staleTime: 5 * 60_000 });

/** `poll` re-asks every few seconds while a code waits to be used, so "connected" shows by itself. */
export const useDirectorBot = (enabled = true, poll = false) =>
  useQuery({ queryKey: qk.telegram.director, queryFn: directorBotApi.status, enabled, refetchInterval: poll ? 4000 : false });

/** A centre teacher's own Telegram link; `poll` as for the director's. */
export const useTeacherBot = (enabled = true, poll = false) =>
  useQuery({ queryKey: qk.telegram.teacher, queryFn: teacherBotApi.status, enabled, refetchInterval: poll ? 4000 : false });

export const useTeam = (enabled = true) =>
  useQuery({ queryKey: qk.crm.team, queryFn: () => crmApi.team(), enabled });

export const useContractTemplates = (enabled = true) =>
  useQuery({ queryKey: qk.contracts.templates, queryFn: () => contractsApi.templates(), enabled, staleTime: 30_000 });

export const useContractOptions = (studentId: string | null, enabled = true) =>
  useQuery({
    queryKey: [...qk.contracts.all, 'options', studentId ?? ''] as const,
    queryFn: () => contractsApi.options(studentId!),
    enabled: enabled && Boolean(studentId),
  });

export const useStudentContracts = (studentId: string | null, enabled = true) =>
  useQuery({
    queryKey: qk.contracts.student(studentId ?? ''),
    queryFn: () => contractsApi.forStudent(studentId!),
    enabled: enabled && Boolean(studentId),
  });

export const useRoles = (enabled = true) =>
  useQuery({ queryKey: qk.roles.list, queryFn: () => rolesApi.list(), enabled, staleTime: 30_000 });

export const useRolePeople = (enabled = true) =>
  useQuery({ queryKey: qk.roles.people, queryFn: () => rolesApi.people(), enabled });

export const usePlatformRoles = (enabled = true) =>
  useQuery({ queryKey: qk.platformRoles.all, queryFn: () => platformRolesApi.list(), enabled, staleTime: 30_000 });

export const useStaff = (params: ListParams = {}, enabled = true) =>
  useQuery({ queryKey: qk.staff.list(params), queryFn: () => staffApi.list(params), ...listOptions, enabled });

export const useExpenses = (params: ListParams = {}) =>
  useQuery({ queryKey: qk.expenses.list(params), queryFn: () => expensesApi.list(params), ...listOptions });

export const useEnrollments = (params: ListParams = {}) =>
  useQuery({ queryKey: qk.enrollments.list(params), queryFn: () => enrollmentsApi.list(params), ...listOptions });

/**
 * How many students a group has now (one row is fetched; `total` is the count).
 * Inside the enrollments family, so adding someone refreshes it.
 */
export const useActiveCount = (courseId: string) =>
  useQuery({
    queryKey: qk.enrollments.list({ courseId, status: 'active', pageSize: 1 }),
    queryFn: () => enrollmentsApi.list({ courseId, status: 'active', pageSize: 1 }),
    enabled: courseId !== '',
    ...listOptions,
  });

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

/** A course centre's stopping of students who have not paid. Inside the settings family. */
export const usePaymentStopsSettings = () =>
  useQuery({ queryKey: qk.paymentStopsSettings, queryFn: settingsApi.paymentStops });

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

export const useTimeline = (params: { studentId?: string; courseId?: string }, enabled = true) =>
  useQuery({
    queryKey: qk.payments.timeline(params),
    queryFn: () => financeApi.timeline(params),
    enabled: enabled && Boolean(params.studentId || params.courseId),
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

// ── Mutations ───────────────────────────────────────────────────────────────

/**
 * Refetch whole key families after a write.
 *
 * Every page grew its own `refresh()`, and most named too few families — a
 * payment refreshed the payments list but not debtors or the dashboard, so the
 * screen disagreed with itself until someone reloaded. Pass a module-level
 * constant (`FINANCE_KEYS`) rather than an inline array, so the returned
 * callback keeps a stable identity.
 */
export function useRefresh(keys: readonly QueryKey[]) {
  const client = useQueryClient();
  return useCallback(async () => {
    await Promise.all(keys.map((key) => client.invalidateQueries({ queryKey: key })));
  }, [client, keys]);
}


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
