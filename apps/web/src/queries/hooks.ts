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
import { loadAll } from './loadAll';
import type {
  CourseDto,
  DiscountDto,
  EnrollmentDto,
  OfficeDto,
  Paginated,
  RoomDto,
  StudentDto,
  TeacherDto,
  UserDto,
} from '@edu/contracts';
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

// ── Whole lists ─────────────────────────────────────────────────────────────

/**
 * Every row (see `loadAll`), for lists that are searched in the browser and
 * for pickers. `enabled` false until a picker opens keeps a page from loading
 * every student or group it may never show.
 */
const useAll = <T extends { id: string }>(
  key: (filters: Record<string, unknown>) => QueryKey,
  list: (params: ListParams) => Promise<Paginated<T>>,
  params: ListParams,
  enabled: boolean,
) =>
  useQuery({
    queryKey: key({ ...params, all: true }),
    queryFn: () => loadAll(list, params),
    enabled,
    ...listOptions,
  });

export const useAllStudents = (params: ListParams = {}, enabled = true) =>
  useAll<StudentDto>(qk.students.list, studentsApi.list, params, enabled);
export const useAllTeachers = (enabled = true) => useAll<TeacherDto>(qk.teachers.list, teachersApi.list, {}, enabled);
/** Every group, by name. */
export const useAllCourses = (enabled = true) => useAll<CourseDto>(qk.courses.list, coursesApi.list, {}, enabled);
export const useAllOffices = (enabled = true) => useAll<OfficeDto>(qk.offices.list, officesApi.list, {}, enabled);
export const useAllRooms = (enabled = true) => useAll<RoomDto>(qk.rooms.list, roomsApi.list, {}, enabled);
export const useAllStaff = (enabled = true) => useAll<UserDto>(qk.staff.list, staffApi.list, {}, enabled);
export const useAllDiscounts = (enabled = true) => useAll<DiscountDto>(qk.discounts.list, discountsApi.list, {}, enabled);
export const useAllEnrollments = (params: ListParams = {}) =>
  useAll<EnrollmentDto>(qk.enrollments.list, enrollmentsApi.list, params, true);

// ── Lists, a page at a time ─────────────────────────────────────────────────

export const useStudents = (params: ListParams = {}, enabled = true) =>
  useQuery({ queryKey: qk.students.list(params), queryFn: () => studentsApi.list(params), enabled, ...listOptions });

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
function orEmpty<T>(request: Promise<T[]>): Promise<T[]> {
  return request.catch((err: unknown) => {
    if (err instanceof ApiError && err.status === 403) return [];
    throw err;
  });
}

export const useStudentDetail = (id: string | null) =>
  useQuery({
    queryKey: qk.students.detail(id ?? ''),
    queryFn: async () => {
      const [student, enrollments, payments, studentDiscounts] = await Promise.all([
        studentsApi.get(id!),
        loadAll(enrollmentsApi.list, { studentId: id! }),
        orEmpty(loadAll(paymentsApi.list, { studentId: id! })),
        orEmpty(loadAll(studentDiscountsApi.list, { studentId: id! })),
      ]);
      return { student, enrollments, payments, studentDiscounts };
    },
    enabled: Boolean(id),
  });

/** One teacher, for their page. Inside the family, so the list's edits refresh it. */
export const useTeacherDetail = (id: string | null) =>
  useQuery({ queryKey: qk.teachers.detail(id ?? ''), queryFn: () => teachersApi.get(id!), enabled: Boolean(id) });

/**
 * The group detail panel's data, as one cache entry. See `useStudentDetail`.
 * Its payments and its activity grow without end, so they come a page at a
 * time, and its sums from the server (`useGroupMoney`).
 */
export const useCourseDetail = (id: string | null) =>
  useQuery({
    queryKey: qk.courses.detail(id ?? ''),
    queryFn: async () => {
      const [course, enrollments, studentDiscounts] = await Promise.all([
        coursesApi.get(id!),
        loadAll(enrollmentsApi.list, { courseId: id! }),
        orEmpty(loadAll(studentDiscountsApi.list, { courseId: id! })),
      ]);
      return { course, enrollments, studentDiscounts };
    },
    enabled: Boolean(id),
  });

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

export const useExpenses = (params: ListParams = {}) =>
  useQuery({ queryKey: qk.expenses.list(params), queryFn: () => expensesApi.list(params), ...listOptions });

/** What the list's filters come to, every page of it. */
export const useExpenseSummary = (params: { month?: string; officeId?: string; search?: string } = {}) =>
  useQuery({ queryKey: qk.expenses.summary(params), queryFn: () => expensesApi.summary(params), ...listOptions });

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

export const usePayments = (params: ListParams = {}, enabled = true) =>
  useQuery({ queryKey: qk.payments.list(params), queryFn: () => paymentsApi.list(params), enabled, ...listOptions });

/** What happened to a student or a group, newest first, a page at a time. */
export const useActivity = (
  entityType: 'student' | 'course',
  entityId: string,
  params: { page: number; pageSize: number },
  enabled = true,
) =>
  useQuery({
    queryKey: (entityType === 'student' ? qk.students : qk.courses).activity(entityId, params),
    queryFn: () => activityApi.list({ entityType, entityId, ...params }),
    enabled,
    ...listOptions,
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
  useQuery({ queryKey: qk.dashboard.summary({ officeId }), queryFn: () => financeApi.dashboard(officeId) });

export const useRevenueTrend = (months = 6, officeId?: string) =>
  useQuery({
    queryKey: qk.dashboard.revenue({ months, officeId }),
    queryFn: () => financeApi.revenueTrend(months, officeId),
  });

/** Payment records added up by the server: a page of them cannot say what the month comes to. */
export const usePaymentTotals = (params: Parameters<typeof financeApi.totals>[0]) =>
  useQuery({ queryKey: qk.payments.summary(params), queryFn: () => financeApi.totals(params), ...listOptions });

/** A student's billed, paid and outstanding; outstanding is their line on Debtors → Total. */
export const useStudentBalance = (studentId: string, enabled = true) =>
  useQuery({ queryKey: qk.payments.balance(studentId), queryFn: () => financeApi.balance(studentId), enabled });

/** A group's "Total expected" and "Total collected". */
export const useGroupMoney = (courseId: string, enabled = true) =>
  useQuery({ queryKey: qk.payments.group(courseId), queryFn: () => financeApi.groupMoney(courseId), enabled });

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
