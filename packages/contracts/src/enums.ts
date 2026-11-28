/**
 * Closed value sets shared by the API and the browser.
 *
 * These are the only domain vocabulary the two sides must agree on literally:
 * they are stored in the database and compared by value, so a typo on either
 * side is a silent behaviour change rather than a type error. Field *names*
 * are not shared — the wire format is camelCase and the database is snake_case.
 *
 * Each union is paired with a frozen array so runtime validation (class-validator,
 * a `<select>`, a migration seed) can iterate the same source of truth.
 */

/** `transferred` = left for another school; the record is archived, never deleted. */
export const STUDENT_STATUSES = ['active', 'inactive', 'graduated', 'transferred'] as const;
export type StudentStatus = (typeof STUDENT_STATUSES)[number];

export const GENDERS = ['male', 'female', 'other'] as const;
export type Gender = (typeof GENDERS)[number];

export const TEACHER_STATUSES = ['active', 'inactive'] as const;
export type TeacherStatus = (typeof TEACHER_STATUSES)[number];

export const ENROLLMENT_STATUSES = ['active', 'completed', 'withdrawn'] as const;
export type EnrollmentStatus = (typeof ENROLLMENT_STATUSES)[number];

export const PAYMENT_TYPES = ['monthly', 'one_time'] as const;
export type PaymentType = (typeof PAYMENT_TYPES)[number];

export const PAYMENT_STATUSES = ['pending', 'partial', 'paid', 'overdue'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const EXPENSE_CATEGORIES = [
  'rent',
  'salaries',
  'supplies',
  'utilities',
  'marketing',
  'other',
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const ORG_TYPES = ['private_school', 'course_center'] as const;
export type OrgType = (typeof ORG_TYPES)[number];

export const ORG_STATUSES = ['active', 'suspended'] as const;
export type OrgStatus = (typeof ORG_STATUSES)[number];

export const REGISTRATION_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type RegistrationStatus = (typeof REGISTRATION_STATUSES)[number];

/**
 * `admin` and `member` both have full access to their organization. `teacher`
 * exists only in private schools and is enforced server-side: a teacher reaches
 * only the routes marked for them, and only their own classes and subjects.
 */
export const USER_ROLES = ['admin', 'member', 'teacher'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_STATUSES = ['active', 'disabled'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const DISCOUNT_TYPES = ['amount', 'percent'] as const;
export type DiscountType = (typeof DISCOUNT_TYPES)[number];

/**
 * How a course centre's group bills a month. `monthly` (Oylik): the whole month
 * whatever day a student starts. `daily` (Kunlik): the month's fee divided by
 * its lessons, for the lessons a student is there for — from the day they
 * start to the day they leave, less the missed lessons marked "to'lanmaydi".
 * A private school's groups are always `monthly`.
 */
export const BILLING_TYPES = ['monthly', 'daily'] as const;
export type BillingType = (typeof BILLING_TYPES)[number];

/** The day of the month a course centre's fee falls due. */
export const CENTRE_DUE_DAY = 5;

export const DISCOUNT_APPLY_TO = ['all_months', 'specific_month'] as const;
export type DiscountApplyTo = (typeof DISCOUNT_APPLY_TO)[number];

export const MONTH_STATUSES = [
  'paid',
  'partial',
  'unpaid',
  'overdue',
  'upcoming',
  'not_enrolled',
  // A month that costs nothing: a group fee of 0, a full scholarship, a 100% discount.
  'free',
] as const;
export type MonthStatus = (typeof MONTH_STATUSES)[number];

export const CHAT_SENDERS = ['visitor', 'staff'] as const;
export type ChatSender = (typeof CHAT_SENDERS)[number];

export const CHAT_THREAD_STATUSES = ['open', 'closed'] as const;
export type ChatThreadStatus = (typeof CHAT_THREAD_STATUSES)[number];

/**
 * Which table an authenticated principal came from. Org users and platform
 * admins live in separate tables, so anything that references "who did this"
 * carries this discriminator alongside the id.
 */
export const ACTOR_TYPES = ['user', 'admin'] as const;
export type ActorType = (typeof ACTOR_TYPES)[number];

/**
 * Interface languages. Stored on users, admins and registration requests, where
 * `null` means "never chosen" and the browser's own language decides. Also sent
 * as `Accept-Language` on every request so the API answers errors in kind.
 */
export const LANGUAGES = ['uz', 'ru', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];

/** Light or dark. `null` on an account means never chosen, which shows light. */
export const THEMES = ['light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value);
}

// ── Private schools ─────────────────────────────────────────────────────────

/** How an academic year is split into grading periods; chosen per year. */
export const PERIOD_TYPES = ['quarter', 'semester'] as const;
export type PeriodType = (typeof PERIOD_TYPES)[number];

export const ACADEMIC_YEAR_STATUSES = ['planned', 'active', 'closed'] as const;
export type AcademicYearStatus = (typeof ACADEMIC_YEAR_STATUSES)[number];

/**
 * What kind of lesson a mark belongs to. This is *data*, not a closed set: each
 * school keeps its own list in Settings and picks one when building the
 * curriculum. The six below are created for every new school so nobody starts
 * from an empty list, and they carry a `code` so the interface can translate
 * them; a school's own additions have no code and show exactly as typed.
 */
export const BUILTIN_LESSON_TYPES = [
  'lesson',
  'control_work',
  'practical',
  'laboratory',
  'test',
  'exam',
] as const;
export type BuiltinLessonType = (typeof BUILTIN_LESSON_TYPES)[number];

/** The 5-point scale. Marks run 1–5; 1 and 2 are both failing. */
export const GRADE_MIN = 1;
export const GRADE_MAX = 5;

/**
 * Attendance on one lesson. `late` still counts as attended; `excused` is an
 * absence the school accepted (illness, a family reason) and is reported apart
 * from an unexcused `absent`.
 */
export const ATTENDANCE_STATUSES = ['present', 'absent', 'late', 'excused'] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

/**
 * A lesson that actually happened, on a date. `scheduled` is one the timetable
 * promises and nobody has opened yet; `cancelled` keeps the record without
 * expecting attendance or grades.
 */
export const LESSON_SESSION_STATUSES = ['scheduled', 'held', 'cancelled'] as const;
export type LessonSessionStatus = (typeof LESSON_SESSION_STATUSES)[number];

/** ISO weekday numbers: 1 = Monday … 7 = Sunday. */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
export type Weekday = (typeof WEEKDAYS)[number];

/** Why a class membership ended. */
export const CLASS_END_REASONS = ['transfer', 'removed', 'year_end'] as const;
export type ClassEndReason = (typeof CLASS_END_REASONS)[number];

/**
 * A student's overall result from their final grades: every final 5 is
 * excellent, all 4–5 is good, any 3 is satisfactory, any 1 or 2 is
 * unsatisfactory.
 * `incomplete` while some subject has no final yet.
 */
export const OVERALL_RESULTS = ['excellent', 'good', 'satisfactory', 'unsatisfactory', 'incomplete'] as const;
export type OverallResult = (typeof OVERALL_RESULTS)[number];
