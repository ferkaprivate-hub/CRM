/**
 * Query keys.
 *
 * The filter object is always the LAST segment. That ordering is what lets a
 * list share a prefix with its own filtered variants, so `invalidateQueries`
 * on `qk.students.all` refreshes every page and filter combination at once,
 * and `placeholderData: keepPreviousData` can match the previous page while the
 * next one loads instead of flashing an empty table.
 */
export const qk = {
  me: ['me'] as const,
  bootstrap: ['bootstrap'] as const,

  students: {
    all: ['students'] as const,
    list: (filters: Record<string, unknown>) => ['students', 'list', filters] as const,
    detail: (id: string) => ['students', 'detail', id] as const,
  },
  teachers: {
    all: ['teachers'] as const,
    list: (filters: Record<string, unknown>) => ['teachers', 'list', filters] as const,
    detail: (id: string) => ['teachers', 'detail', id] as const,
  },
  courses: {
    all: ['courses'] as const,
    list: (filters: Record<string, unknown>) => ['courses', 'list', filters] as const,
    detail: (id: string) => ['courses', 'detail', id] as const,
  },
  offices: {
    all: ['offices'] as const,
    list: (filters: Record<string, unknown>) => ['offices', 'list', filters] as const,
  },
  staff: {
    all: ['staff'] as const,
    list: (filters: Record<string, unknown>) => ['staff', 'list', filters] as const,
  },
  expenses: {
    all: ['expenses'] as const,
    list: (filters: Record<string, unknown>) => ['expenses', 'list', filters] as const,
  },
  enrollments: {
    all: ['enrollments'] as const,
    list: (filters: Record<string, unknown>) => ['enrollments', 'list', filters] as const,
  },
  payments: {
    all: ['payments'] as const,
    list: (filters: Record<string, unknown>) => ['payments', 'list', filters] as const,
    timeline: (filters: Record<string, unknown>) => ['payments', 'timeline', filters] as const,
  },
  debtors: {
    all: ['debtors'] as const,
    list: (filters: Record<string, unknown>) => ['debtors', 'list', filters] as const,
  },
  dashboard: {
    all: ['dashboard'] as const,
    summary: ['dashboard', 'summary'] as const,
    revenue: (months: number) => ['dashboard', 'revenue', months] as const,
  },
  discounts: {
    all: ['discounts'] as const,
    list: (filters: Record<string, unknown>) => ['discounts', 'list', filters] as const,
  },
  studentDiscounts: {
    all: ['studentDiscounts'] as const,
    list: (filters: Record<string, unknown>) => ['studentDiscounts', 'list', filters] as const,
  },
  activity: {
    all: ['activity'] as const,
    list: (filters: Record<string, unknown>) => ['activity', 'list', filters] as const,
  },
  settings: ['settings'] as const,
  search: (term: string) => ['search', term] as const,
  notifications: {
    all: ['notifications'] as const,
    list: (filters: Record<string, unknown>) => ['notifications', 'list', filters] as const,
  },
  chat: {
    all: ['chat'] as const,
    messages: (threadId: string) => ['chat', 'messages', threadId] as const,
  },
  admin: {
    all: ['admin'] as const,
    stats: ['admin', 'stats'] as const,
    visits: (days: number) => ['admin', 'visits', days] as const,
    registrations: (filters: Record<string, unknown>) =>
      ['admin', 'registrations', filters] as const,
    organizations: (filters: Record<string, unknown>) =>
      ['admin', 'organizations', filters] as const,
    telegram: ['admin', 'telegram'] as const,
  },
} as const;

/**
 * Money and roster data change when a colleague acts, not only when you do, so
 * anything financial is invalidated together.
 *
 * Enrolling, withdrawing, changing an individual fee or granting a discount all
 * rewrite the bill for a student, so `enrollments` belongs here too — and
 * because a detail view is keyed under its own resource family
 * (`['students','detail',id]`), invalidating `qk.students.all` refreshes the
 * open detail panel as well as every list behind it.
 */
export const FINANCE_KEYS = [
  qk.payments.all,
  qk.debtors.all,
  qk.dashboard.all,
  qk.students.all,
  qk.courses.all,
  qk.enrollments.all,
  qk.studentDiscounts.all,
];
