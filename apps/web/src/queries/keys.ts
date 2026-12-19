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
    /** A centre student's lessons in a month: inside the family, so money writes refresh it. */
    lessons: (id: string, filters: Record<string, unknown>) => ['students', 'lessons', id, filters] as const,
    /** What happened to a student: inside the family, so every write about one refreshes it. */
    activity: (id: string, filters: Record<string, unknown>) => ['students', 'activity', id, filters] as const,
  },
  teachers: {
    all: ['teachers'] as const,
    list: (filters: Record<string, unknown>) => ['teachers', 'list', filters] as const,
    detail: (id: string) => ['teachers', 'detail', id] as const,
    /** A teacher's page: groups, a school's classes and subjects, work periods. */
    teaching: (id: string) => ['teachers', 'teaching', id] as const,
  },
  /**
   * Teacher salaries (course centres). A month is worked out on every read from
   * lessons, registers, terms and payouts, so anything that moves those
   * refreshes this family: see SALARY_KEYS, SCHEDULE_KEYS and FINANCE_KEYS.
   */
  salaries: {
    all: ['salaries'] as const,
    month: (filters: Record<string, unknown>) => ['salaries', 'month', filters] as const,
    detail: (teacherId: string, filters: Record<string, unknown>) => ['salaries', 'detail', teacherId, filters] as const,
    terms: (teacherId: string) => ['salaries', 'terms', teacherId] as const,
    teacherMonths: (teacherId: string) => ['salaries', 'teacherMonths', teacherId] as const,
  },
  salaryTariffs: {
    all: ['salaryTariffs'] as const,
  },
  /** Settings → Grading categories, and the attendance window's + menu (course centres). */
  gradingCategories: ['gradingCategories'] as const,
  /** Settings → Lesson types, and the choice in the attendance window (course centres). A school's are in `school`. */
  centreLessonTypes: ['centreLessonTypes'] as const,
  courses: {
    all: ['courses'] as const,
    list: (filters: Record<string, unknown>) => ['courses', 'list', filters] as const,
    detail: (id: string) => ['courses', 'detail', id] as const,
    activity: (id: string, filters: Record<string, unknown>) => ['courses', 'activity', id, filters] as const,
    // Schedules and lessons live inside the family on purpose: every write that
    // refreshes groups refreshes an open calendar too.
    calendar: (id: string, filters: Record<string, unknown>) => ['courses', 'calendar', id, filters] as const,
    schedules: (id: string) => ['courses', 'schedules', id] as const,
    lesson: (courseId: string, sessionId: string, date: string) => ['courses', 'lesson', courseId, sessionId, date] as const,
    mine: ['courses', 'mine'] as const,
  },
  /**
   * What a schedule form would do, asked while it is being filled in. Outside the
   * `courses` family on purpose: saving refreshes that family, and a form still on
   * screen would ask again about a schedule its own save has just ended.
   */
  schedulePreview: (id: string, filters: Record<string, unknown>) => ['schedulePreview', id, filters] as const,
  offices: {
    all: ['offices'] as const,
    list: (filters: Record<string, unknown>) => ['offices', 'list', filters] as const,
  },
  rooms: {
    all: ['rooms'] as const,
    list: (filters: Record<string, unknown>) => ['rooms', 'list', filters] as const,
  },
  cameras: {
    all: ['cameras'] as const,
    live: ['cameras', 'live'] as const,
  },
  tasks: {
    all: ['tasks'] as const,
    list: (filters: Record<string, unknown>) => ['tasks', 'list', filters] as const,
  },
  contracts: {
    all: ['contracts'] as const,
    templates: ['contracts', 'templates'] as const,
    student: (studentId: string) => ['contracts', 'student', studentId] as const,
  },
  roles: {
    all: ['roles'] as const,
    list: ['roles', 'list'] as const,
    people: ['roles', 'people'] as const,
  },
  platformRoles: {
    all: ['platformRoles'] as const,
  },
  crm: {
    all: ['crm'] as const,
    statuses: ['crm', 'statuses'] as const,
    campaigns: ['crm', 'campaigns'] as const,
    team: ['crm', 'team'] as const,
    leads: (filters: Record<string, unknown>) => ['crm', 'leads', filters] as const,
    lead: (id: string) => ['crm', 'lead', id] as const,
  },
  staff: {
    all: ['staff'] as const,
    list: (filters: Record<string, unknown>) => ['staff', 'list', filters] as const,
  },
  expenses: {
    all: ['expenses'] as const,
    list: (filters: Record<string, unknown>) => ['expenses', 'list', filters] as const,
    summary: (filters: Record<string, unknown>) => ['expenses', 'summary', filters] as const,
  },
  enrollments: {
    all: ['enrollments'] as const,
    list: (filters: Record<string, unknown>) => ['enrollments', 'list', filters] as const,
    /** The sums of a move to another group, for one enrolment and what the window says. */
    movePreview: (id: string, input: Record<string, unknown>) => ['enrollments', 'movePreview', id, input] as const,
  },
  payments: {
    all: ['payments'] as const,
    list: (filters: Record<string, unknown>) => ['payments', 'list', filters] as const,
    timeline: (filters: Record<string, unknown>) => ['payments', 'timeline', filters] as const,
    /** Sums the server adds up: a month's records, a student's three totals, a group's expected and collected. */
    summary: (filters: Record<string, unknown>) => ['payments', 'summary', filters] as const,
    balance: (studentId: string) => ['payments', 'balance', studentId] as const,
    group: (courseId: string) => ['payments', 'group', courseId] as const,
  },
  debtors: {
    all: ['debtors'] as const,
    list: (filters: Record<string, unknown>) => ['debtors', 'list', filters] as const,
  },
  dashboard: {
    all: ['dashboard'] as const,
    summary: (filters: Record<string, unknown>) => ['dashboard', 'summary', filters] as const,
    revenue: (filters: Record<string, unknown>) => ['dashboard', 'revenue', filters] as const,
  },
  discounts: {
    all: ['discounts'] as const,
    list: (filters: Record<string, unknown>) => ['discounts', 'list', filters] as const,
  },
  studentDiscounts: {
    all: ['studentDiscounts'] as const,
    list: (filters: Record<string, unknown>) => ['studentDiscounts', 'list', filters] as const,
  },
  settings: ['settings'] as const,
  /** Under `settings` on purpose: whatever refreshes the settings refreshes it. */
  paymentStopsSettings: ['settings', 'paymentStops'] as const,
  telegram: {
    debtorsBot: ['telegram', 'debtorsBot'] as const,
    /** The director's own link to the bot, and the centre's sending time. */
    director: ['telegram', 'director'] as const,
    /** A centre teacher's own link, for the attendance reminders. */
    teacher: ['telegram', 'teacher'] as const,
  },
  search: (term: string) => ['search', term] as const,
  notifications: {
    all: ['notifications'] as const,
    list: (filters: Record<string, unknown>) => ['notifications', 'list', filters] as const,
  },
  chat: {
    all: ['chat'] as const,
    messages: (threadId: string) => ['chat', 'messages', threadId] as const,
  },
  /**
   * Private-school data. Everything sits under one prefix on purpose: a class
   * change moves members, subjects, the timetable and the journal together, so
   * invalidating `['school']` is the honest refresh — see SCHOOL_KEYS.
   */
  school: {
    all: ['school'] as const,
    years: ['school', 'years'] as const,
    slots: ['school', 'slots'] as const,
    settings: ['school', 'settings'] as const,
    subjects: (filters: Record<string, unknown>) => ['school', 'subjects', filters] as const,
    classes: (filters: Record<string, unknown>) => ['school', 'classes', filters] as const,
    schoolClass: (id: string) => ['school', 'class', id] as const,
    members: (id: string) => ['school', 'members', id] as const,
    classSubjects: (id: string) => ['school', 'classSubjects', id] as const,
    curriculum: (filters: Record<string, unknown>) => ['school', 'curriculum', filters] as const,
    lessons: (filters: Record<string, unknown>) => ['school', 'lessons', filters] as const,
    home: ['school', 'home'] as const,
    journal: (filters: Record<string, unknown>) => ['school', 'journal', filters] as const,
    yearJournal: (filters: Record<string, unknown>) => ['school', 'yearJournal', filters] as const,
    academic: (studentId: string) => ['school', 'academic', studentId] as const,
    lessonTypes: (filters: Record<string, unknown>) => ['school', 'lessonTypes', filters] as const,
    sessions: (filters: Record<string, unknown>) => ['school', 'sessions', filters] as const,
    session: (id: string) => ['school', 'session', id] as const,
    monitoring: (date: string) => ['school', 'monitoring', date] as const,
    attendanceReport: (filters: Record<string, unknown>) => ['school', 'attendanceReport', filters] as const,
    gradeReport: (filters: Record<string, unknown>) => ['school', 'gradeReport', filters] as const,
    studentAttendance: (studentId: string, filters: Record<string, unknown>) =>
      ['school', 'studentAttendance', studentId, filters] as const,
    groupNow: (courseId: string) => ['school', 'groupNow', courseId] as const,
    groupWeek: (courseId: string, filters: Record<string, unknown>) =>
      ['school', 'groupWeek', courseId, filters] as const,
    studentWeek: (studentId: string, filters: Record<string, unknown>) =>
      ['school', 'studentWeek', studentId, filters] as const,
    transcripts: (studentId: string) => ['school', 'transcripts', studentId] as const,
    transcript: (id: string) => ['school', 'transcript', id] as const,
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
  // Deleting a student or a group takes its register marks with it, which a
  // teacher's month is counted from.
  qk.salaries.all,
  // A fee paid, a discount or a student leaving closes the task about the unpaid
  // fee by itself (course centres).
  qk.tasks.all,
];

/**
 * Every school write refreshes all school data plus the student and teacher
 * lists: a transfer changes a student's status, a teacher login changes the
 * teachers table.
 */
/** A contract on a student also shows in that student's activity log. */
export const CONTRACT_KEYS = [qk.contracts.all, qk.students.all];

/**
 * A role edit changes what people see, including the signed-in person's own
 * menus — so the session is refreshed too, and Staff lists show the new names.
 */
export const ROLE_KEYS = [qk.roles.all, qk.platformRoles.all, qk.me, qk.staff.all, qk.crm.all];

/** Anything that changes a lead refreshes the whole CRM, plus the bell. */
export const CRM_KEYS = [qk.crm.all, qk.notifications.all];

/** A bot switched in the admin panel also changes the links on every group form. */
export const TELEGRAM_KEYS = [qk.admin.telegram, qk.telegram.debtorsBot];
/** The director's bot panel; the group form's time hint follows the centre's time. */
export const DIRECTOR_BOT_KEYS = [qk.telegram.director, qk.telegram.debtorsBot];
/** A teacher's own link; the director sees it on the teacher's page. */
export const TEACHER_BOT_KEYS = [qk.telegram.teacher, qk.teachers.all];

/**
 * A schedule or a lesson moves more than its own calendar: group cards show the
 * week, cameras and rooms say who is in each room, and a lesson given to
 * another teacher moves to that teacher's salary.
 */
export const SCHEDULE_KEYS = [qk.courses.all, qk.cameras.all, qk.rooms.all, qk.salaries.all];

/**
 * A tariff, a teacher's tariff, a payout, a KPI or a penalty. Teachers come along because their
 * page shows the tariff and months, and the tariff list counts its teachers.
 */
export const SALARY_KEYS = [qk.salaries.all, qk.salaryTariffs.all, qk.teachers.all];

/**
 * Taking a register. In a Kunlik group a missed lesson can lower the month's
 * bill, so money and the roster refresh with the calendar.
 */
export const ATTENDANCE_KEYS = [...SCHEDULE_KEYS, ...FINANCE_KEYS];

export const TASK_KEYS = [qk.tasks.all, qk.notifications.all, qk.students.all];

export const SCHOOL_KEYS = [qk.school.all, qk.students.all, qk.teachers.all];

/**
 * A school's group ends with the school year of its classes, and its end date
 * is where billing stops. Connecting a class, deleting one or moving a year's
 * end therefore moves bills, debtors and the group's status as well.
 */
export const SCHOOL_GROUP_KEYS = [...SCHOOL_KEYS, ...FINANCE_KEYS];
